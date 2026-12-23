// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { TimelineBar } from './TimelineBar'
import type { TimelineSegments } from './timeline'

describe('TimelineBar — шкала передачи', () => {
  afterEach(cleanup)

  it('ставит светлый участок и точку по процентам из сегментов', () => {
    const seg: TimelineSegments = { dot: 42.5, seekLeft: 10, seekWidth: 55 }
    const { container } = render(<TimelineBar seg={seg} />)
    const spans = container.querySelectorAll('span')
    expect(spans.length).toBe(3)
    expect(spans[0].className).toContain('bg-white/15')
    expect(spans[1].className).toContain('bg-white/50')
    expect(spans[1].style.left).toBe('10%')
    expect(spans[1].style.width).toBe('55%')
    expect(spans[2].style.left).toBe('42.5%')
  })

  it('корректно рисует нулевой и полный доступный участок', () => {
    const { container, rerender } = render(
      <TimelineBar seg={{ dot: 0, seekLeft: 0, seekWidth: 0 }} />,
    )
    let spans = container.querySelectorAll('span')
    expect(spans[2].style.left).toBe('0%')
    expect(spans[1].style.width).toBe('0%')

    rerender(<TimelineBar seg={{ dot: 100, seekLeft: 25, seekWidth: 75 }} />)
    spans = container.querySelectorAll('span')
    expect(spans[1].style.left).toBe('25%')
    expect(spans[1].style.width).toBe('75%')
    expect(spans[2].style.left).toBe('100%')
  })
})
