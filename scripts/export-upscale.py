"""Export the CPU ONNX models Nadir runs for 4x upscale.

SEN2SRLite is the 10-band pipeline (RGB+NIR and red-edge/SWIR) from
https://huggingface.co/tacofoundation/SEN2SR (CC0).

Usage: python3 scripts/export-upscale.py [output-dir]
"""

from __future__ import annotations

import hashlib
import importlib.util
import sys
import urllib.request
from pathlib import Path

import torch
import torch.nn.functional as F
from torch import nn

ROOT = Path(__file__).resolve().parents[1]
OUT = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "models"
CACHE = Path("/tmp/upscale-src")
SEN2_BASE = "https://huggingface.co/tacofoundation/SEN2SR/resolve/main/SEN2SRLite/main"
CNN_COMMIT = "f564fcff9cfc087978d6b85a377e831fafc2e572"
CNN_SHA256 = "e60014894000bb5f8fb00354fe7aa6761323841a80a072cb4e61773e7f268fda"
CNN_URL = f"https://raw.githubusercontent.com/ESAOpenSR/sen2sr/{CNN_COMMIT}/sen2sr/models/opensr_baseline/cnn.py"


def fetch(url: str, dest: Path) -> None:
    dest.parent.mkdir(parents=True, exist_ok=True)
    if dest.exists() and dest.stat().st_size > 0:
        return
    print(f"download {dest.name}", flush=True)
    urllib.request.urlretrieve(url, dest)


def sha256_file(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def fetch_pinned(url: str, dest: Path, expected: str) -> None:
    dest.parent.mkdir(parents=True, exist_ok=True)
    if not dest.exists() or sha256_file(dest) != expected:
        print(f"download {dest.name}", flush=True)
        urllib.request.urlretrieve(url, dest)
    if sha256_file(dest) != expected:
        dest.unlink(missing_ok=True)
        raise RuntimeError("SEN2SR CNN source did not match the pinned hash.")


def load_cnn():
    dest = CACHE / "cnn.py"
    fetch_pinned(CNN_URL, dest, CNN_SHA256)
    spec = importlib.util.spec_from_file_location("sen2cnn", dest)
    if spec is None or spec.loader is None:
        raise RuntimeError("Could not load the SEN2SR CNN source.")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class HardConstraint(nn.Module):
    def __init__(self, mask: torch.Tensor, bands: list[int] | None):
        super().__init__()
        self.register_buffer("low_pass_mask", mask.float())
        self.bands = bands

    def forward(self, lr: torch.Tensor, sr: torch.Tensor) -> torch.Tensor:
        source = lr if self.bands is None else lr[:, self.bands]
        lr_up = F.interpolate(source, size=sr.shape[-2:], mode="bicubic", antialias=True)
        sr_fft = torch.fft.fftshift(torch.fft.fftn(sr, dim=(-2, -1)))
        lr_fft = torch.fft.fftshift(torch.fft.fftn(lr_up, dim=(-2, -1)))
        high = 1 - self.low_pass_mask
        mixed = torch.fft.ifftshift(lr_fft * self.low_pass_mask + sr_fft * high)
        return torch.real(torch.fft.ifft2(mixed))


class Sen2Pipeline(nn.Module):
    """Official SEN2SRLite 10-band order: B02, B03, B04, B05, B06, B07, B08, B8A, B11, B12."""

    def __init__(self, rgbn: nn.Module, f2: nn.Module, f4: nn.Module, f4_constraint: HardConstraint):
        super().__init__()
        self.rgbn = rgbn
        self.f2 = f2
        self.f4 = f4
        self.f4_constraint = f4_constraint

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        bands_20m = [3, 4, 5, 7, 8, 9]
        bands_10m = [2, 1, 0, 6]
        allbands = self.f2(x)
        rswir_10m = allbands[:, bands_20m]
        rswir_bilinear = F.interpolate(rswir_10m, scale_factor=4, mode="bilinear", antialias=True)
        rgbn = self.rgbn(x[:, bands_10m])[:, [2, 1, 0, 3]]
        fused = torch.clamp(self.f4(torch.cat([rswir_bilinear, rgbn], dim=1)), min=0)
        rswir = self.f4_constraint(rswir_10m, fused)
        return torch.stack(
            [
                rgbn[:, 0],
                rgbn[:, 1],
                rgbn[:, 2],
                rswir[:, 0],
                rswir[:, 1],
                rswir[:, 2],
                rgbn[:, 3],
                rswir[:, 3],
                rswir[:, 4],
                rswir[:, 5],
            ],
            dim=1,
        )


def fuse_span(module: nn.Module, cnn) -> nn.Module:
    module.eval()
    for layer in module.modules():
        if isinstance(layer, cnn.Conv3XC):
            layer.update_params()

            def forward(x, conv=layer):
                out = conv.eval_conv(x)
                if conv.has_relu:
                    out = F.leaky_relu(out, negative_slope=0.05)
                return out

            layer.forward = forward
        if isinstance(layer, (nn.SiLU, nn.LeakyReLU)):
            layer.inplace = False
    return module


def span(cnn, weights: dict, channels_in: int, channels_out: int, upscale: int) -> nn.Module:
    model = cnn.CNNSR(channels_in, channels_out, 24, upscale, True, False, 6)
    missing, unexpected = model.load_state_dict(weights, strict=False)
    real_missing = [key for key in missing if not key.endswith("eval_conv.weight") and not key.endswith("eval_conv.bias")]
    if real_missing or unexpected:
        raise RuntimeError(f"SEN2SR weights did not match ({len(real_missing)} missing, {len(unexpected)} unexpected).")
    return fuse_span(model, cnn)


def export_sen2sr(cnn) -> None:
    import safetensors.torch

    folder = CACHE / "sen2sr"
    for name in (
        "sr_model.safetensor",
        "sr_hard_constraint.safetensor",
        "f2_model.safetensor",
        "f2_hard_constraint.safetensor",
        "model.safetensor",
        "hard_constraint.safetensor",
    ):
        fetch(f"{SEN2_BASE}/{name}", folder / name)
    rgbn = span(cnn, safetensors.torch.load_file(folder / "sr_model.safetensor"), 4, 4, 4)
    f2_net = span(cnn, safetensors.torch.load_file(folder / "f2_model.safetensor"), 10, 6, 1)
    f2_mask = safetensors.torch.load_file(folder / "f2_hard_constraint.safetensor")["weights"]

    class F2(nn.Module):
        def __init__(self):
            super().__init__()
            self.net = f2_net
            self.constraint = HardConstraint(f2_mask, [0, 1, 2, 3, 4, 5])

        def resample(self, x: torch.Tensor) -> torch.Tensor:
            bands_20m = x[:, [3, 4, 5, 7, 8, 9]]
            bands_10m = x[:, [0, 1, 2, 6]]
            down = F.interpolate(bands_20m, scale_factor=0.5, mode="nearest")
            up = F.interpolate(down, scale_factor=2, mode="bilinear", antialias=True)
            return torch.cat([up, bands_10m], dim=1)

        def forward(self, x: torch.Tensor) -> torch.Tensor:
            rgbn = x[:, [0, 1, 2, 6]]
            resampled = self.resample(x)
            sr = torch.clamp(self.net(resampled), min=0)
            sr = self.constraint(resampled, sr)
            return torch.stack(
                [rgbn[:, 0], rgbn[:, 1], rgbn[:, 2], sr[:, 0], sr[:, 1], sr[:, 2], rgbn[:, 3], sr[:, 3], sr[:, 4], sr[:, 5]],
                dim=1,
            )

    f4 = span(cnn, safetensors.torch.load_file(folder / "model.safetensor"), 10, 6, 1)
    f4_mask = safetensors.torch.load_file(folder / "hard_constraint.safetensor")["weights"]
    # The RGBN model applies its own hard constraint. Official load.py wraps it before the pipeline.
    rgbn_mask = safetensors.torch.load_file(folder / "sr_hard_constraint.safetensor")["weights"]

    class Rgbn(nn.Module):
        def __init__(self):
            super().__init__()
            self.net = rgbn
            self.constraint = HardConstraint(rgbn_mask, None)

        def forward(self, x: torch.Tensor) -> torch.Tensor:
            sr = torch.clamp(self.net(x), min=0)
            return self.constraint(x, sr)

    pipeline = Sen2Pipeline(Rgbn(), F2(), f4, HardConstraint(f4_mask, None)).eval()
    dummy = torch.rand(1, 10, 128, 128)
    with torch.no_grad():
        sample = pipeline(dummy)
    if tuple(sample.shape) != (1, 10, 512, 512):
        raise RuntimeError(f"SEN2SR output shape {tuple(sample.shape)}")
    dest = OUT / "sen2sr-lite-10band-x4.onnx"
    torch.onnx.export(
        pipeline,
        dummy,
        dest,
        input_names=["input"],
        output_names=["output"],
        opset_version=18,
        dynamo=True,
    )
    print(f"wrote {dest} ({dest.stat().st_size} bytes)", flush=True)


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    export_sen2sr(load_cnn())


if __name__ == "__main__":
    main()
