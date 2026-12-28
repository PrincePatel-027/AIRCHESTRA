import { expect, it, vi } from 'vitest'
import { cpuLoader, openCamera } from './startup'
it('requests a preferred frame rate and relaxes unsupported constraints once', async () => {
  const getUserMedia = vi
    .fn()
    .mockRejectedValueOnce(new DOMException('unsupported', 'OverconstrainedError'))
    .mockResolvedValueOnce('stream')
  expect(await openCamera({ getUserMedia } as unknown as MediaDevices, () => true)).toBe('stream')
  expect(getUserMedia.mock.calls[0][0].video.frameRate.max).toBeUndefined()
  expect(getUserMedia).toHaveBeenLastCalledWith({ video: true, audio: false })
})
it.each(['NotAllowedError', 'NotReadableError', 'OverconstrainedError'])(
  'avoids duplicate requests on denial, busy or cancellation (%s)',
  async (name) => {
    const error = new DOMException('test', name)
    const getUserMedia = vi.fn().mockRejectedValue(error)
    await expect(
      openCamera(
        { getUserMedia } as unknown as MediaDevices,
        () => name !== 'OverconstrainedError',
      ),
    ).rejects.toBe(error)
    expect(getUserMedia).toHaveBeenCalledTimes(1)
  },
)
it('remembers a worker failure for the session', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  const worker = vi.fn().mockRejectedValue(new Error('blocked'))
  const direct = vi.fn().mockResolvedValue('direct')
  const loader = cpuLoader(worker, direct, () => true, false)
  expect(await loader.load()).toBe('direct')
  expect(await loader.load()).toBe('direct')
  expect(worker).toHaveBeenCalledTimes(1)
  warn.mockRestore()
})
it('never starts fallback after a cancelled worker startup', async () => {
  const direct = vi.fn()
  const loader = cpuLoader(
    vi.fn().mockRejectedValue(new Error('cancelled')),
    direct,
    () => false,
    false,
  )
  await expect(loader.load()).rejects.toThrow('cancelled')
  expect(direct).not.toHaveBeenCalled()
})
it('keeps the chosen desk camera on constraint fallback', async () => {
  const getUserMedia = vi
    .fn()
    .mockRejectedValueOnce(new DOMException('unsupported', 'OverconstrainedError'))
    .mockResolvedValueOnce('stream')
  await openCamera({ getUserMedia } as unknown as MediaDevices, () => true, 'desk')
  expect(getUserMedia).toHaveBeenCalledTimes(2)
  for (const [request] of getUserMedia.mock.calls)
    expect(request).toMatchObject({ video: { deviceId: { exact: 'desk' } }, audio: false })
})
