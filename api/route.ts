import type { Request, Response } from 'express';

export async function POST(req: Request, res: Response): Promise<void> {
  const { text, images = [] } = req.body ?? {};

  const response = await fetch('https://generativelanguage.googleapis.com/v1beta/interactions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Api-Revision': '2026-05-20',
      'x-goog-api-key': process.env.GEMINI_API_KEY ?? '',
    },
    body: JSON.stringify({
      model: 'lyria-3.5',
      input: [
        { type: 'text', text },
        ...(Array.isArray(images)
          ? images.map((image: { mime_type: string; data: string }) => ({
              type: 'image',
              mime_type: image.mime_type,
              data: image.data,
            }))
          : []),
      ],
      response_format: {
        type: 'audio',
        mime_type: 'audio/mp3',
      },
    }),
  });

  const body = await response.text();
  res
    .status(response.status)
    .type(response.headers.get('content-type') || 'application/json')
    .send(body);
}
