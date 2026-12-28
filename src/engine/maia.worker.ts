import * as ort from 'onnxruntime-web/wasm';
import { addressOf } from '../base.ts';
import { DEMO } from '../demo/here.ts';
import { keptMaia } from '../demo/maia.ts';
import { PLANES, SQUARES, type MaiaInput, type MaiaOutput } from './maia.ts';

ort.env.wasm.numThreads = crossOriginIsolated ? Math.max(1, Math.min(4, Math.floor(navigator.hardwareConcurrency / 2))) : 1;
ort.env.wasm.wasmPaths = { mjs: addressOf('/engine/onnx/ort-wasm-simd-threaded.mjs'), wasm: addressOf('/engine/onnx/ort-wasm-simd-threaded.wasm') };

const session = (DEMO ? keptMaia() : fetch('/engine/maia3.onnx'))
  .then((response) => {
    if (!response.ok) throw new Error('Maia is not on this computer yet.');
    return response.arrayBuffer();
  })
  .then((model) => ort.InferenceSession.create(new Uint8Array(model), { executionProviders: ['wasm'], graphOptimizationLevel: 'basic' }));
session.catch(() => undefined);

export type Question = { id: number; input: MaiaInput };
export type Answer = { id: number } & ({ output: MaiaOutput } | { error: string });

const floats = (data: Float32Array, ...dims: number[]) => new ort.Tensor('float32', data, dims);

self.addEventListener('message', async ({ data: { id, input } }: MessageEvent<Question>) => {
  let answer: Answer;
  try {
    const n = input.self.length;
    const result = await (await session).run({
      tokens: floats(input.boards, n, SQUARES, PLANES),
      elo_self: floats(input.self, n),
      elo_oppo: floats(input.other, n),
    });
    answer = {
      id,
      output: { moves: result['logits_move']!.data as Float32Array, outcomes: result['logits_value']!.data as Float32Array },
    };
  } catch (error) {
    answer = { id, error: (error as Error).message };
  }
  postMessage(answer);
});
