import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { resetStorage } from '../test/setup'
import {
  clearControlConfig,
  loadControlConfig,
  normalizeControlUrl,
  parseControlProvisioning,
  provisionControlFromLocation,
  saveControlConfig,
} from './config'

const win = window as unknown as {
  location?: { search: string; pathname: string; hash?: string }
  history?: { replaceState: (data: unknown, title: string, url: string) => void }
}

describe('config — подключение к серверу управления', () => {
  beforeEach(() => resetStorage())
  afterEach(() => {
    delete win.location
    delete win.history
    vi.restoreAllMocks()
  })

  it('нормализует адрес и отклоняет некорректные схемы', () => {
    expect(normalizeControlUrl('https://control.example.com/')).toBe('https://control.example.com')
    expect(normalizeControlUrl('https://control.example.com/api/')).toBe('https://control.example.com/api')
    expect(normalizeControlUrl('http://192.168.1.61:8787')).toBe('http://192.168.1.61:8787')
    expect(normalizeControlUrl('ftp://example.com')).toBeNull()
    expect(normalizeControlUrl('')).toBeNull()
    expect(normalizeControlUrl('not a url')).toBeNull()
  })

  it('сохраняет, читает и очищает настройки', () => {
    expect(loadControlConfig()).toBeNull()
    expect(saveControlConfig({ url: 'https://control.example.com/', token: ' tv-token ' })).toBe(true)
    expect(loadControlConfig()).toEqual({ url: 'https://control.example.com', token: 'tv-token' })
    clearControlConfig()
    expect(loadControlConfig()).toBeNull()
  })

  it('разбирает ссылку подключения и убирает токен из query', () => {
    const r = parseControlProvisioning('?foo=1&control=https%3A%2F%2Fcontrol.example.com%2F&token=abc')
    expect(r.config).toEqual({ url: 'https://control.example.com', token: 'abc' })
    expect(r.cleanSearch).toBe('?foo=1')
  })

  it('не принимает ссылку без токена или с плохим адресом, но чистит параметры', () => {
    expect(parseControlProvisioning('?control=https://control.example.com')).toEqual({ config: null, cleanSearch: '' })
    expect(parseControlProvisioning('?control=ftp://x&token=t')).toEqual({ config: null, cleanSearch: '' })
    expect(parseControlProvisioning('?foo=bar')).toEqual({ config: null, cleanSearch: '?foo=bar' })
  })

  it('возвращает false при пустых/некорректных данных и ошибках localStorage', () => {
    expect(saveControlConfig({ url: 'https://control.example.com', token: '  ' })).toBe(false)
    expect(saveControlConfig({ url: 'not a url', token: 't' })).toBe(false)
    vi.spyOn(localStorage, 'getItem').mockImplementation(() => { throw new Error('blocked') })
    expect(loadControlConfig()).toBeNull()
    vi.restoreAllMocks()
    vi.spyOn(localStorage, 'setItem').mockImplementation(() => { throw new Error('quota') })
    expect(saveControlConfig({ url: 'https://control.example.com', token: 't' })).toBe(false)
    vi.restoreAllMocks()
    vi.spyOn(localStorage, 'removeItem').mockImplementation(() => { throw new Error('blocked') })
    expect(() => clearControlConfig()).not.toThrow()
  })

  it('provisionControlFromLocation сохраняет конфиг и чистит адресную строку', () => {
    const replaceState = vi.fn()
    win.location = {
      search: '?foo=1&control=https%3A%2F%2Fcontrol.example.com%2F&token=abc',
      pathname: '/zala-web/',
      hash: '#/tv',
    }
    win.history = { replaceState }
    expect(provisionControlFromLocation()).toBe(true)
    expect(loadControlConfig()).toEqual({ url: 'https://control.example.com', token: 'abc' })
    expect(replaceState).toHaveBeenCalledWith(null, '', '/zala-web/?foo=1#/tv')
  })

  it('provisionControlFromLocation без конфига возвращает false и переживает ошибку history', () => {
    win.location = { search: '?foo=1', pathname: '/zala-web/', hash: '' }
    win.history = { replaceState: vi.fn(() => { throw new Error('history') }) }
    expect(provisionControlFromLocation()).toBe(false)

    win.location = { search: '?control=https%3A%2F%2Fcontrol.example.com&token=t', pathname: '/zala-web/', hash: '' }
    expect(provisionControlFromLocation()).toBe(true)

    delete win.location
    expect(provisionControlFromLocation()).toBe(false)
  })
})
