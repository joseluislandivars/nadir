import type { NextApiRequest, NextApiResponse } from "next";
import { serveDownload } from "@/lib/server/serve-download";

export const config = {
  api: {
    bodyParser: false,
    responseLimit: false,
  },
};

export default function handler(req: NextApiRequest, res: NextApiResponse) {
  return serveDownload(req, res);
}
