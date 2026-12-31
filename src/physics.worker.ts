import { simulate, type SimulationInput, type SimulationFailure } from './physics'

self.onmessage = ({ data }: MessageEvent<SimulationInput>) => {
  try {
    const result = simulate(data)
    self.postMessage(result, { transfer: [result.frames.buffer] })
  } catch (error) {
    const response: SimulationFailure = {
      id: data.id,
      error: error instanceof Error ? error.message : 'Fehler in der Physiksimulation',
    }
    self.postMessage(response)
  }
}
