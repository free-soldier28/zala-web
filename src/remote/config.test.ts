import { beforeEach, describe, expect, it } from 'vitest'
import { resetStorage } from '../test/setup'
import {
  clearControlConfig,
  loadControlConfig,
  normalizeControlUrl,
  parseControlProvisioning,
  saveControlConfig,
} from './config'

describe('config — подключение к серверу управления', () => {
  beforeEach(() => resetStorage())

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
})
