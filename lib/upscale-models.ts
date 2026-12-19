/** Pinned bytes for the 4× models. ONNX Runtime reads the graph; it does not unpickle these files. */
export const UPSCALE_MODEL_FILES: { model: "sen2sr"; name: string; sha256: string }[] = [
  {
    model: "sen2sr",
    name: "sen2sr-lite-10band-x4.onnx",
    sha256: "74e91a9e969fbebf51e0e35c00791587e68b864f566d12d59ae6af1e23e38675",
  },
  {
    model: "sen2sr",
    name: "sen2sr-lite-10band-x4.onnx.data",
    sha256: "cdbfa829deb81ccc087b1cc19cd11cffa5b518180b0acf80f8d03ba4e5375af5",
  },
];

export const UPSCALE_BLOCKED_BYTES = ["PyFunc", "custom_op_library", "__reduce__", "cPickle"] as const;
