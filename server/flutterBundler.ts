import fs from 'fs';
import path from 'path';
import { ZipArchive } from 'archiver';
import type { Response } from 'express';

export function streamFlutterProjectZip(res: Response) {
  const flutterDir = path.resolve(process.cwd(), 'flutter_inspector_app');
  if (!fs.existsSync(flutterDir)) {
    res.status(404).json({ error: 'Flutter Android 16 프로젝트 폴더를 찾을 수 없습니다.' });
    return;
  }

  res.setHeader('Content-Type', 'application/zip');
  res.setHeader(
    'Content-Disposition',
    'attachment; filename="ohseyokr_inspector_flutter_android16.zip"'
  );

  const archive = new ZipArchive({ zlib: { level: 9 } });
  archive.on('error', (err: Error) => {
    if (!res.headersSent) {
      res.status(500).json({ error: err.message });
    }
  });
  archive.pipe(res);
  archive.directory(flutterDir, 'ohseyokr_inspector_flutter_android16');
  archive.finalize();
}
