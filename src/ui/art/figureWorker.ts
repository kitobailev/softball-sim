import { paintFigure, type FigureOrder } from './figure';

/** Draws people away from the main thread, so nothing on screen ever waits for them. */
self.onmessage = ({ data }: MessageEvent<FigureOrder>) => {
  const picture = paintFigure(data);
  self.postMessage(picture, { transfer: [picture.data.buffer] });
};
