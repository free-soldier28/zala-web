import { afterEach, describe, expect, it } from 'vitest'
import { mapOttChannel, type OttChannel } from './channels'
import { useLang } from '../../i18n'

function ott(overrides: Partial<OttChannel> = {}): OttChannel {
  return {
    bcid: '5001191',
    bcname: 'Беларусь 1',
    num: '1',
    logo: 'logo.png',
    ottURL: 'https://mfe.svc.ott.zala.by/hls/TOKEN_HLS/variant.m3u8',
    isOttEncrypted: '0',
    isErotic: '0',
    subjects: ['10', '20'],
    ...overrides,
  }
}

const subjectNames = new Map([
  ['10', 'Общедоступный пакет'],
  ['20', 'HD'],
  ['30', 'Для взрослых'],
])

describe('mapOttChannel', () => {
  it('превращает запись OTT в канал приложения', () => {
    const ch = mapOttChannel(ott(), 0, subjectNames)

    expect(ch).toMatchObject({
      id: '5001191',
      name: 'Беларусь 1',
      number: 1,
      category: 'Общедоступный пакет',
      subjects: ['Общедоступный пакет', 'HD'],
      hd: true,
      source: 'real',
      streamUrl: 'https://mfe.svc.ott.zala.by/hls/TOKEN_HLS/variant.m3u8',
      logoUrl: 'https://fe.svc.ott.zala.by/images/logo.png',
      adult: false,
    })
  })

  it('признак «для взрослых» берётся только из флага isErotic', () => {
    expect(mapOttChannel(ott({ isErotic: '1' }), 0, subjectNames)?.adult).toBe(true)
    expect(mapOttChannel(ott({ isErotic: 1 }), 0, subjectNames)?.adult).toBe(true)
    expect(mapOttChannel(ott({ isErotic: '0' }), 0, subjectNames)?.adult).toBe(false)
    // одной категории «Для взрослых» без флага недостаточно
    expect(mapOttChannel(ott({ isErotic: '0', subjects: ['30'] }), 0, subjectNames)?.adult).toBe(false)
  })

  it('пропускает зашифрованные каналы и каналы без HLS', () => {
    expect(mapOttChannel(ott({ isOttEncrypted: '1' }), 0, subjectNames)).toBeNull()
    expect(mapOttChannel(ott({ ottURL: 'https://example.com/stream.mp4' }), 0, subjectNames)).toBeNull()
    expect(mapOttChannel(ott({ ottURL: undefined }), 0, subjectNames)).toBeNull()
  })

  it('пропускает канал без названия', () => {
    expect(mapOttChannel(ott({ bcname: '   ' }), 0, subjectNames)).toBeNull()
  })

  it('http-поток повышается до https', () => {
    const ch = mapOttChannel(ott({ ottURL: 'http://mfe.svc.ott.zala.by/hls/TOKEN_HLS/variant.m3u8' }), 0, subjectNames)
    expect(ch?.streamUrl).toBe('https://mfe.svc.ott.zala.by/hls/TOKEN_HLS/variant.m3u8')
  })
})

describe('mapOttChannel — язык интерфейса', () => {
  afterEach(() => { useLang.getState().setLang('ru') })

  it('каналу без категорий даётся нейтральная подпись на языке интерфейса', () => {
    const noSubjects = new Map<string, string>()

    useLang.getState().setLang('ru')
    expect(mapOttChannel(ott({ subjects: [] }), 0, noSubjects)?.category).toBe('Общие')

    useLang.getState().setLang('en')
    expect(mapOttChannel(ott({ subjects: [] }), 0, noSubjects)?.category).toBe('General')
  })
})
