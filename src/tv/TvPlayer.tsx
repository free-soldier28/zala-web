import { useCallback, useEffect, useRef, useState } from 'react'
import type { Channel, Programme } from '../api'
import { useCurrentChannel } from '../hooks/useCurrentChannel'
import { usePlayer } from '../store/player'
import { useChannels } from '../store/channels'
import { VideoPlayer, type PlayerApi } from '../components/player/VideoPlayer'
import { useT, fmtTime } from '../i18n'
import { tvKey } from './keys'
import { cycleIndex } from './nav'
import { pickChannel } from './playback'
import { timelineFor } from './timeline'
import { TimelineBar } from './TimelineBar'
import { InfoCard } from './InfoCard'
import { ControlBar } from './ControlBar'
import { ChannelListPanel } from './ChannelListPanel'
import { TvMenu } from './TvMenu'
import { ProgrammePanel } from './ProgrammePanel'

const INFO_MS = 5000

type Panel = 'none' | 'controls' | 'channels' | 'programme' | 'menu'

/**
 * Экран просмотра под пульт: видео занимает весь экран, всё остальное —
 * панели поверх, которые появляются по кнопке и закрываются «назад».
 * ↑↓ — канал, ←→ — перемотка по архиву, OK — панель управления.
 */
export function TvPlayer() {
  const t = useT()
  const { channel, now, programmes, restOfDay, archiveDepth } = useCurrentChannel()
  const setChannel = usePlayer((s) => s.setChannel)
  const channels = useChannelList()
  const [panel, setPanel] = useState<Panel>('none')
  const [infoUntil, setInfoUntil] = useState(0)
  const [infoClosing, setInfoClosing] = useState(false)
  const openCount = useRef(0)

  const showInfo = useCallback(() => {
    setInfoClosing(false)
    setInfoUntil(Date.now() + INFO_MS)
  }, [])

  // плашка гаснет через 5 с (последние 0,5 с — растворяется)
  useEffect(() => {
    if (!infoUntil) return
    const left = infoUntil - Date.now()
    const close = window.setTimeout(() => setInfoClosing(true), Math.max(0, left - 500))
    const off = window.setTimeout(() => { setInfoUntil(0); setInfoClosing(false) }, Math.max(0, left))
    return () => { window.clearTimeout(close); window.clearTimeout(off) }
  }, [infoUntil])

  /** ↑↓ по списку каналов с сохранением правил запоминания. */
  const stepChannel = useCallback((delta: number) => {
    if (channels.length < 2) return
    const idx = channels.findIndex((c) => c.id === channel?.id)
    const target = channels[cycleIndex(channels.length, Math.max(0, idx), delta)]
    if (target) pickChannel(target, setChannel)
  }, [channels, channel?.id, setChannel])

  /** Выбор канала из левого списка: включить поток и закрыть панель. */
  const selectChannel = useCallback((picked: Channel) => {
    pickChannel(picked, setChannel)
    setPanel('none')
  }, [setChannel])

  // канал сменился (стрелкой или из списка) — плашка и закрытие панелей
  const shownId = useRef(channel?.id)
  useEffect(() => {
    if (shownId.current === channel?.id) return
    shownId.current = channel?.id
    showInfo()
    setPanel('none')
  }, [channel?.id, showInfo])

  const closePanel = useCallback(() => setPanel('none'), [])

  if (!channel) {
    return <div className="grid h-full place-items-center text-[1.4em] text-ink-2">{t('loadingChannels')}</div>
  }

  return (
    <TvStage
      channel={channel}
      now={now}
      programmes={programmes}
      restOfDay={restOfDay}
      archiveDepth={archiveDepth}
      panel={panel}
      setPanel={setPanel}
      infoUntil={infoUntil}
      infoClosing={infoClosing}
      /** каждое открытие списка — новый ключ: курсор начинается с текущего канала */
      focusResetKey={openCount.current++}
      stepChannel={stepChannel}
      selectChannel={selectChannel}
      closePanel={closePanel}
      showInfo={showInfo}
    />
  )
}

interface StageProps {
  channel: Channel
  now?: Programme

  programmes: Programme[]
  restOfDay: Programme[]
  archiveDepth: number | undefined
  panel: Panel
  setPanel(p: Panel): void
  infoUntil: number
  infoClosing: boolean
  focusResetKey: number
  stepChannel(delta: number): void
  /** выбрать канал из левого списка */
  selectChannel(channel: Channel): void
  closePanel(): void
  /** показать плашку канала заново (после перехода стрелками из панели) */
  showInfo(): void
}

/** Развёртка экрана: один обработчик клавиш раздаёт их по открытым панелям. */
function TvStage({
  channel, now, programmes, restOfDay, archiveDepth,
  panel, setPanel, infoUntil, infoClosing, focusResetKey, stepChannel, selectChannel, closePanel, showInfo,
}: StageProps) {
  const t = useT()
  const setTimeshift = usePlayer((s) => s.setTimeshift)
  const apiRef = useRef<PlayerApi | null>(null)
  const fullscreenRef = useRef(false)

  const toggleFullscreen = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen()
    else void document.documentElement.requestFullscreen().catch(() => { /* телевизор может запретить */ })
    fullscreenRef.current = !fullscreenRef.current
  }, [])

  // глобальный разбор кнопок: зависит только от того, какая панель открыта.
  // Панели экспортируют свои шаги (handleKey) — общий обработчик лишь решает,
  // кому передать клавишу, и перехватывает «назад».
  const controlBarRef = useRef<{ handleKey(key: string): boolean } | null>(null)
  const channelsRef = useRef<{ handleKey(key: string): boolean } | null>(null)
  const programmeRef = useRef<{ handleKey(key: string): boolean } | null>(null)
  const menuRef = useRef<{ handleKey(key: string): boolean } | null>(null)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const key = tvKey(e)
      if (!key) return
      // удержание имеет смысл только у стрелок
      if (e.repeat && key !== 'up' && key !== 'down' && key !== 'left' && key !== 'right') return

      if (panel === 'none') {
        if (key === 'up') { e.preventDefault(); stepChannel(-1) }
        else if (key === 'down') { e.preventDefault(); stepChannel(1) }
        // перемотка: показываем таймлайн с точкой, чтобы видеть, куда ушло время
        else if (key === 'left') { e.preventDefault(); apiRef.current?.stepArchive(-60); showInfo() }
        else if (key === 'right') { e.preventDefault(); apiRef.current?.stepArchive(60); showInfo() }
        else if (key === 'ok' || key === 'playpause') { e.preventDefault(); setPanel('controls') }
        // «назад» — самый быстрый путь к списку каналов: одна кнопка с любого пульта
        else if (key === 'back') { e.preventDefault(); setPanel('channels') }
        return
      }

      // открытая панель первой пробует израсходовать клавишу
      const handler =
        panel === 'controls' ? controlBarRef.current
        : panel === 'channels' ? channelsRef.current
        : panel === 'programme' ? programmeRef.current
        : menuRef.current
      const raw = e.key === ' ' ? ' ' : e.key
      if (handler?.handleKey(raw)) {
        e.preventDefault()
        return
      }
      // стрелки, которые панель не взяла, листают канал с закрытой панелью
      if (key === 'up' || key === 'down') {
        e.preventDefault()
        stepChannel(key === 'up' ? -1 : 1)
        setPanel('none')
        showInfo()
      } else if (key === 'back') {
        e.preventDefault()
        closePanel()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [panel, stepChannel, closePanel, setPanel, showInfo])

  // подсказка внизу: какие кнопки работают в текущей зоне
  const hint = panel === 'none' ? t('hintVideo')
    : panel === 'controls' ? t('hintControls')
    : panel === 'channels' ? t('hintChannels')
    : panel === 'menu' ? t('hintMenu')
    : t('hintProgramme')

  const openChannels = useCallback(() => setPanel('channels'), [setPanel])
  const openProgramme = useCallback(() => setPanel('programme'), [setPanel])
  const openMenu = useCallback(() => setPanel('menu'), [setPanel])

  /** Панели поверх видео: получают состояние и управление плеером. */
  const renderPanels = useCallback((api: PlayerApi) => {
    apiRef.current = api
    // передача в точке воспроизведения (в архиве — не «сейчас» эфира)
    const prog = api.prog
    return (
      <>
        {infoUntil > 0 && <InfoCard channel={channel} now={now} ending={infoClosing} />}

        {/* при переключении канала и перемотке снизу — таймлайн передачи
            с точкой в позиции воспроизведения; прячем, когда открыта панель
            управления (там своя шкала) */}
        {infoUntil > 0 && prog && panel === 'none' && (
          <div
            className={`pointer-events-none absolute inset-x-0 bottom-0 z-10 bg-gradient-to-t from-black/85 via-black/45 to-transparent px-[4%] pb-[0.5em] pt-[1.8em] transition-opacity duration-500 ${
              infoClosing ? 'opacity-0' : 'opacity-100'
            }`}
          >
            <div className="flex items-center gap-[0.8em] font-mono text-[0.95em] leading-none tabular-nums text-white/85">
              <span>{fmtTime(prog.start)}</span>
              <span className="min-w-0 flex-1">
                <TimelineBar seg={timelineFor(prog, api.progPos, api.lagSec, api.archiveDepth)} />
              </span>
              <span>{fmtTime(prog.stop)}</span>
            </div>
          </div>
        )}

        {panel === 'controls' && (
          <ControlBar
            apiRef={controlBarRef}
            api={api}
            channel={channel}
            programmes={programmes}
            onOpenChannels={openChannels}
            onOpenProgramme={openProgramme}
            onOpenMenu={openMenu}
          />
        )}
        {panel === 'channels' && (
          <ChannelListPanel
            open
            apiRef={channelsRef}
            onSelect={selectChannel}
            currentId={channel.id}
            focusResetKey={focusResetKey}
          />
        )}
        {panel === 'programme' && (
          <ProgrammePanel
            programmes={restOfDay}
            apiRef={programmeRef}
            onSelect={(p) => {
              // «смотреть с этого места»: старт архива с начала передачи
              setTimeshift(p.start)
              setPanel('none')
            }}
          />
        )}
        {panel === 'menu' && (
          <TvMenu
            open
            apiRef={menuRef}
            fullscreen={fullscreenRef.current}
            onToggleFullscreen={toggleFullscreen}
          />
        )}
      </>
    )
  }, [channel, now, panel, programmes, restOfDay, infoUntil, infoClosing, focusResetKey,
      selectChannel, closePanel, openChannels, openProgramme, openMenu, toggleFullscreen, setPanel, setTimeshift])

  return (
    <div className="flex h-full w-full flex-col bg-black">
      {/* видео занимает всё, что осталось над нижней полосой подсказки */}
      <div className="relative min-h-0 flex-1">
        <VideoPlayer
          src={channel.streamUrl}
          title={channel.name}
          subtitle={now ? `${fmtTime(now.start)}–${fmtTime(now.stop)} · ${now.title}` : undefined}
          forceLive={channel.source === 'real'}
          archiveSeconds={archiveDepth}
          programmes={programmes}
          tv
        >
          {renderPanels}
        </VideoPlayer>
      </div>
      {/* подсказка пульта вынесена за пределы картинки — не налезает на видео.
          На чистом видео она гаснет одновременно с верхней плашкой канала,
          а пока открыта любая панель — остаётся видимой */}
      {(infoUntil > 0 || panel !== 'none') && (
        <p
          className={`pointer-events-none shrink-0 select-none bg-black px-[4%] py-[0.35em] text-center text-[0.9em] text-white/55 transition-opacity duration-500 ${
            infoClosing && panel === 'none' ? 'opacity-0' : 'opacity-100'
          }`}
        >
          {hint}
        </p>
      )}
    </div>
  )
}

/** Каналы для стрелок ↑↓: как в списке панели — без взрослых каналов. */
function useChannelList(): Channel[] {
  const channels = useChannels((s) => s.channels)
  return channels.filter((c) => !c.adult)
}
