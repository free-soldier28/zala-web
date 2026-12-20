import { describe, expect, it } from 'vitest'
import { tvKey, tvKeyPress } from './keys'

describe('tvKey — кнопки пульта', () => {
  it('стрелки и OK', () => {
    expect(tvKey({ key: 'ArrowUp', keyCode: 38 })).toBe('up')
    expect(tvKey({ key: 'ArrowDown', keyCode: 40 })).toBe('down')
    expect(tvKey({ key: 'ArrowLeft', keyCode: 37 })).toBe('left')
    expect(tvKey({ key: 'ArrowRight', keyCode: 39 })).toBe('right')
    expect(tvKey({ key: 'Enter', keyCode: 13 })).toBe('ok')
  })

  it('«назад» под разными именами', () => {
    expect(tvKey({ key: 'Escape', keyCode: 27 })).toBe('back')
    expect(tvKey({ key: 'GoBack' })).toBe('back')
    expect(tvKey({ key: 'BrowserBack', keyCode: 166 })).toBe('back')
  })

  it('медиа-клавиши и меню', () => {
    expect(tvKey({ key: 'MediaPlayPause' })).toBe('playpause')
    expect(tvKey({ key: 'MediaPlay' })).toBe('play')
    expect(tvKey({ key: 'MediaPause' })).toBe('pause')
    expect(tvKey({ key: 'MediaFastForward' })).toBe('forward')
    expect(tvKey({ key: 'MediaRewind' })).toBe('rewind')
    expect(tvKey({ key: 'Menu' })).toBe('menu')
  })

  it('пробел — пауза (привычно с клавиатуры), а не OK', () => {
    expect(tvKey({ key: ' ', keyCode: 32 })).toBe('playpause')
  })

  it('браузер прислал только код кнопки', () => {
    expect(tvKey({ key: 'Unidentified', keyCode: 23 })).toBe('ok')
    expect(tvKey({ key: 'Unidentified', keyCode: 10009 })).toBe('back')
    expect(tvKey({ key: '', keyCode: 461 })).toBe('back')
    expect(tvKey({ keyCode: 461 })).toBe('back')
  })

  it('обычные клавиши клавиатуры пультом не считаются', () => {
    // буква R имеет код 82 — как кнопка «меню» на Android
    expect(tvKey({ key: 'r', keyCode: 82 })).toBeNull()
    expect(tvKey({ key: 'a', keyCode: 65 })).toBeNull()
    expect(tvKey({ key: 'Shift', keyCode: 16 })).toBeNull()
    expect(tvKey({ key: 'Unidentified', keyCode: 9999 })).toBeNull()
  })
})

describe('tvKeyPress — удержание кнопок', () => {
  it('автоповтор ↑↓ не переключает каналы после отпускания', () => {
    // первое нажатие обрабатывается
    expect(tvKeyPress({ key: 'ArrowDown' })).toBe('down')
    expect(tvKeyPress({ key: 'ArrowUp' })).toBe('up')
    // повторы удержания — нет
    expect(tvKeyPress({ key: 'ArrowDown', repeat: true })).toBeNull()
    expect(tvKeyPress({ key: 'ArrowUp', repeat: true })).toBeNull()
    expect(tvKeyPress({ key: 'Unidentified', keyCode: 40, repeat: true })).toBeNull()
  })

  it('для перемотки ←→ автоповтор по-прежнему работает', () => {
    expect(tvKeyPress({ key: 'ArrowLeft', repeat: true })).toBe('left')
    expect(tvKeyPress({ key: 'ArrowRight', repeat: true })).toBe('right')
  })
})
