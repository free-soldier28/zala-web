// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  provision: vi.fn(),
  createRoot: vi.fn(),
  render: vi.fn(),
}))

vi.mock('./remote/config', () => ({
  provisionControlFromLocation: mocks.provision,
}))

vi.mock('./App', () => ({
  default: () => <div>app</div>,
}))

vi.mock('react-dom/client', () => ({
  createRoot: (el: Element) => {
    mocks.createRoot(el)
    return { render: mocks.render }
  },
}))

describe('main', () => {
  it('применяет параметры управления из URL и монтирует приложение в #root', async () => {
    const root = document.createElement('div')
    root.id = 'root'
    document.body.appendChild(root)

    vi.resetModules()
    await import('./main')

    expect(mocks.provision).toHaveBeenCalledTimes(1)
    expect(mocks.createRoot).toHaveBeenCalledWith(root)
    expect(mocks.render).toHaveBeenCalledTimes(1)
    const element = mocks.render.mock.calls[0][0]
    expect(element).toBeTruthy()

    root.remove()
  })
})
