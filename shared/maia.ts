/** Maia-3, as the University of Toronto's CSSLab publishes it under the GPL-3.0. A fixed version, so it never changes here. */
export const MAIA = {
  file: 'maia3.onnx',
  url: 'https://raw.githubusercontent.com/CSSLab/maia-platform-frontend/391ba4f25f25a2bd3f9ba253f24a1a1c33eee96d/public/maia3/maia3_simplified.onnx',
  size: 45_683_801,
  sha256: '47172964fecdc8ee8018e15059dc679baef550766bc7adacec227ada1288624b',
};

/** Why a download did not work, in plain words. Where nobody answers there is only a TypeError. */
export const problemWith = (error: unknown) => (error instanceof TypeError ? 'It comes from the internet, which cannot be reached right now.' : (error as Error).message);
