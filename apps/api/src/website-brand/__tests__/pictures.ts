/** After the first bytes, which say what it is and how large: as much as a photo has. */
const filling = (width: number, height: number) =>
  Buffer.alloc(Math.min(100_000, Math.ceil(width * height * 0.05) + 40), 1);

export function png(width: number, height: number, color = 2): Buffer {
  const head = Buffer.alloc(26);
  Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex').copy(head);
  head.writeUInt32BE(width, 16);
  head.writeUInt32BE(height, 20);
  head[25] = color;
  return Buffer.concat([head, filling(width, height)]);
}

export function jpeg(width: number, height: number): Buffer {
  const app = Buffer.from('ffd8ffe0000601020304', 'hex');
  const frame = Buffer.from('ffc000110800000000030000', 'hex');
  frame.writeUInt16BE(height, 5);
  frame.writeUInt16BE(width, 7);
  return Buffer.concat([app, frame, filling(width, height)]);
}

export function webp(width: number, height: number): Buffer {
  const head = Buffer.alloc(30);
  head.write('RIFF', 0, 'latin1');
  head.write('WEBPVP8X', 8, 'latin1');
  head.writeUIntLE(width - 1, 24, 3);
  head.writeUIntLE(height - 1, 27, 3);
  return Buffer.concat([head, filling(width, height)]);
}
