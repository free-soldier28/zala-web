import { useCallback, useEffect, useRef, useState } from 'react'
import type { Channel, Programme } from '../api'
import { useCurrentChannel } from '../hooks/useCurrentChannel'
import { usePlayer } from '../store/player'
import { useChannels } from '../store/channels'
import { VideoPlayer, type PlayerApi } from '../components/player/VideoPlayer'
import { useT, fmtTime } from '../i18n'
import { useRemoteScreen } from '../remote/tvScreen'
import { tvDigit, tvKey } from './keys'
import { appendChannelDigit, findChannelByNumber } from './digits'
import { createHoldRepeater } from './holdRepeat'
import { dispatchArrow } from './nav'
import { pickChannel, stepChannelIn } from './playback'
import { timelineFor } from './timeline'
import { TimelineBar } from './TimelineBar'
import { InfoCard } from './InfoCard'
import { ControlBar } from './ControlBar'
import { ChannelListPanel, type ListZone } from './ChannelListPanel'
import { TvMenu } from './TvMenu'
import { ProgrammePanel } from './ProgrammePanel'
import { TvBottomHud } from './TvBottomHud'
import { PairingPanel } from './PairingPanel'
import { UpdatePanel } from './UpdatePanel'
import { ExitConfirm, type ExitChoice } from './ExitConfirm'
import { canExitNativeApp, exitNativeApp } from '../remote/native'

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
  const [panel, setPanelState] = useState<Panel>('none')
  const [infoUntil, setInfoUntil] = useState(0)
  const [infoClosing, setInfoClosing] = useState(false)
  const openCount = useRef(0)

  // новый ключ только в момент открытия списка: ререндеры плеера (таймер,
  // загрузка EPG и т.п.) не должны возвращать курсор на текущий канал
  const setPanel = useCallback((p: Panel) => {
    if (p === 'channels') openCount.current += 1
    setPanelState(p)
  }, [])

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
  const stepChannel = useCallback((delta: 1 | -1) => {
    const target = stepChannelIn(channels, channel?.id, delta)
    if (target) pickChannel(target, setChannel)
  }, [channels, channel?.id, setChannel])

  /** Выбор канала из левого списка: включить поток и закрыть панель. */
  const selectChannel = useCallback((picked: Channel) => {
    pickChannel(picked, setChannel)
    setPanel('none')
  }, [setChannel])

  /** Выбор передачи канала из списка: прошедшие и текущие — с начала (архив). */
  const selectProgramme = useCallback((picked: Channel, programme: Programme) => {
    setChannel(picked.id, picked.source === 'real' ? programme.start : null, !picked.adult)
    showInfo()
    setPanel('none')
  }, [setChannel, setPanel, showInfo])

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
      focusResetKey={openCount.current}
      stepChannel={stepChannel}
      selectChannel={selectChannel}
      selectProgramme={selectProgramme}
      channels={channels}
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
  /** выбрать передачу канала (архив — с начала передачи) */
  selectProgramme(channel: Channel, programme: Programme): void
  /** каналы для прямого набора номера */
  channels: Channel[]
  closePanel(): void
  /** показать плашку канала заново (после перехода стрелками из панели) */
  showInfo(): void
}

/** Развёртка экрана: один обработчик клавиш раздаёт их по открытым панелям. */
function TvStage({
  channel, now, programmes, restOfDay, archiveDepth,
  panel, setPanel, infoUntil, infoClosing, focusResetKey, stepChannel, selectChannel, selectProgramme, channels, closePanel, showInfo,
}: StageProps) {
  const t = useT()
  const setTimeshift = usePlayer((s) => s.setTimeshift)
  const timeshiftStart = usePlayer((s) => s.timeshiftStart)
  const clearTimeshift = useCallback(() => setTimeshift(null), [setTimeshift])
  const [listZone, setListZone] = useState<ListZone>('channels')
  useEffect(() => {
    if (panel !== 'channels') setListZone('channels')
  }, [panel])
  const apiRef = useRef<PlayerApi | null>(null)
  const fullscreenRef = useRef(false)

  // «назад» из удалённого управления проходит тот же разбор клавиш, что и
  // кнопка пульта: открытые окна, набор номера и панели обрабатываются одинаково
  const keyHandlerRef = useRef<(e: KeyboardEvent) => void>(() => {})
  const pressBack = useCallback(() => {
    keyHandlerRef.current(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }))
  }, [])

  // Управление с Алисы/API подключено на уровне App и не размонтируется на
  // странице программы; экран плеера отдаёт ему свои обработчики и API плеера
  useRemoteScreen({
    selectChannel,
    stepChannel,
    getApi: () => apiRef.current,
    back: pressBack,
  })
  const [numberInput, setNumberInput] = useState('')
  const [pairingOpen, setPairingOpen] = useState(false)
  const [updateOpen, setUpdateOpen] = useState(false)
  const [exitOpen, setExitOpen] = useState(false)
  const [exitChoice, setExitChoice] = useState<ExitChoice>('cancel')
  // полное закрытие возможно только в нативной Android TV обёртке
  const [exitSupported] = useState(() => canExitNativeApp())
  const updateActionRef = useRef<(() => void) | null>(null)
  const digitsRef = useRef('')
  const digitTimerRef = useRef<number | undefined>(undefined)
  const channelsListRef = useRef(channels)
  channelsListRef.current = channels
  const selectChannelRef = useRef(selectChannel)
  selectChannelRef.current = selectChannel
  const showInfoRef = useRef(showInfo)
  showInfoRef.current = showInfo

  const cancelDigits = useCallback(() => {
    if (digitTimerRef.current !== undefined) {
      window.clearTimeout(digitTimerRef.current)
      digitTimerRef.current = undefined
    }
    digitsRef.current = ''
    setNumberInput('')
  }, [])

  const commitDigits = useCallback(() => {
    if (digitTimerRef.current !== undefined) {
      window.clearTimeout(digitTimerRef.current)
      digitTimerRef.current = undefined
    }
    const raw = digitsRef.current
    digitsRef.current = ''
    setNumberInput('')
    if (!raw) return
    const target = findChannelByNumber(channelsListRef.current, raw)
    if (target) {
      selectChannelRef.current(target)
      showInfoRef.current()
    }
  }, [])

  useEffect(() => () => {
    if (digitTimerRef.current !== undefined) window.clearTimeout(digitTimerRef.current)
  }, [])

  const toggleFullscreen = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen()
    else void document.documentElement.requestFullscreen().catch(() => { /* телевизор может запретить */ })
    fullscreenRef.current = !fullscreenRef.current
  }, [])

  // закрытие приложения: окно подтверждения всегда открывается с «Отмены»
  const openExit = useCallback(() => {
    setPanel('none')
    setExitChoice('cancel')
    setExitOpen(true)
  }, [setPanel])
  const closeExit = useCallback(() => setExitOpen(false), [])
  const confirmExit = useCallback(() => {
    setExitOpen(false)
    exitNativeApp()
  }, [])

  // глобальный разбор кнопок: зависит только от того, какая панель открыта.
  // Панели экспортируют свои шаги (handleKey) — общий обработчик лишь решает,
  // кому передать клавишу, и перехватывает «назад».
  const controlBarRef = useRef<{ handleKey(key: string): boolean } | null>(null)
  const channelsRef = useRef<{ handleKey(key: string): boolean } | null>(null)
  const programmeRef = useRef<{ handleKey(key: string): boolean } | null>(null)
  const menuRef = useRef<{ handleKey(key: string): boolean } | null>(null)

  // актуальный stepChannel для таймера удержания: сам таймер не должен
  // пересоздаваться при смене канала (callback меняет идентичность)
  const stepChannelRef = useRef(stepChannel)
  stepChannelRef.current = stepChannel
  const arrowStepRef = useRef<(dir: 1 | -1) => void>(() => {})
  arrowStepRef.current = (dir) => {
    const handler =
      panel === 'controls' ? controlBarRef.current
      : panel === 'channels' ? channelsRef.current
      : panel === 'programme' ? programmeRef.current
      : panel === 'menu' ? menuRef.current
      : null
    dispatchArrow(dir, {
      panel,
      handlePanel: (rawKey) => handler?.handleKey(rawKey) ?? false,
      stepChannel: (d) => stepChannelRef.current(d),
      closePanel: () => setPanel('none'),
      showInfo,
    })
  }
  const holdRef = useRef<ReturnType<typeof createHoldRepeater> | null>(null)
  if (holdRef.current === null) {
    holdRef.current = createHoldRepeater((dir) => arrowStepRef.current(dir))
  }
  useEffect(() => () => holdRef.current?.stop(), [])

  useEffect(() => {
    const onKeyUp = (e: KeyboardEvent) => {
      if (pairingOpen || updateOpen || exitOpen) return
      const key = tvKey(e)
      if (key !== 'up' && key !== 'down') return
      // Новый APK помечает настоящий keyup флагом zalaRelease; старый шлёт
      // синтетический keyup синхронно за каждым keydown — его игнорируем.
      const release = (e as KeyboardEvent & { zalaRelease?: boolean }).zalaRelease === true
      holdRef.current?.onKeyUp(key === 'down' ? 1 : -1, release)
    }
    const onKey = (e: KeyboardEvent) => {
      // окно сопряжения перехватывает все кнопки; закрывается по OK/назад
      if (pairingOpen) {
        e.preventDefault()
        const k = tvKey(e)
        if (!e.repeat && (k === 'back' || k === 'ok' || k === 'playpause')) setPairingOpen(false)
        return
      }

      // окно обновления: OK запускает установку (если доступно), иначе закрывает
      if (updateOpen) {
        e.preventDefault()
        const k = tvKey(e)
        if (!e.repeat && (k === 'back' || k === 'ok' || k === 'playpause')) {
          if (k !== 'back' && updateActionRef.current) updateActionRef.current()
          else setUpdateOpen(false)
        }
        return
      }

      // подтверждение выхода: ←→ переключают выбор, OK подтверждает, «назад» отменяет
      if (exitOpen) {
        e.preventDefault()
        if (e.repeat) return
        const k = tvKey(e)
        if (k === 'left' || k === 'right') {
          setExitChoice((c) => (c === 'cancel' ? 'exit' : 'cancel'))
        } else if (k === 'back') {
          closeExit()
        } else if (k === 'ok' || k === 'playpause') {
          if (exitChoice === 'exit') confirmExit()
          else closeExit()
        }
        return
      }

      // Цифры пульта: 1–3 цифры, затем переход к каналу с этим номером
      const digit = tvDigit(e)
      if (digit) {
        e.preventDefault()
        if (e.repeat) return
        const { next, complete } = appendChannelDigit(digitsRef.current, digit)
        digitsRef.current = next
        setNumberInput(next)
        if (digitTimerRef.current !== undefined) window.clearTimeout(digitTimerRef.current)
        if (complete) commitDigits()
        else digitTimerRef.current = window.setTimeout(commitDigits, 1200)
        return
      }

      const key = tvKey(e)
      if (!key) return

      // «назад» во время набора номера отменяет ввод, а не открывает список
      if (key === 'back' && digitsRef.current) {
        e.preventDefault()
        cancelDigits()
        return
      }

      // ↑↓ работают и на видео, и в открытых панелях (через dispatchArrow),
      // с автоповтором удержания и остановкой при отпускании
      if (key === 'up' || key === 'down') {
        e.preventDefault()
        holdRef.current?.onKeyDown(key === 'down' ? 1 : -1, e.repeat === true)
        return
      }

      if (panel === 'none') {
        // остальные клавиши на автоповторе не повторяем; ←→ — перемотка
        if (e.repeat && key !== 'left' && key !== 'right') return
        // перемотка: показываем таймлайн с точкой, чтобы видеть, куда ушло время.
        // На канале без архива стрелки ничего не делают, иначе менялся бы адрес
        // потока (в панели управления и горячих клавишах проверка уже есть)
        if (key === 'left' || key === 'right') {
          e.preventDefault()
          const api = apiRef.current
          if (!api?.archiveAvailable) return
          api.stepArchive(key === 'left' ? -60 : 60)
          showInfo()
        }
        else if (key === 'ok' || key === 'playpause') { e.preventDefault(); setPanel('controls') }
        // «назад» — самый быстрый путь к списку каналов: одна кнопка с любого пульта
        else if (key === 'back') { e.preventDefault(); setPanel('channels') }
        return
      }
      // в панелях остальные клавиши (←→, OK, назад) на удержании не повторяем
      if (e.repeat) return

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
      if (key === 'back') {
        e.preventDefault()
        closePanel()
      }
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('keyup', onKeyUp)
    keyHandlerRef.current = onKey
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('keyup', onKeyUp)
    }
  }, [panel, pairingOpen, updateOpen, exitOpen, exitChoice, closeExit, confirmExit, closePanel, setPanel, showInfo, commitDigits, cancelDigits])

  // подсказка внизу: какие кнопки работают в текущей зоне
  const hint = panel === 'none' ? t('hintVideo')
    : panel === 'controls' ? t('hintControls')
    : panel === 'channels' ? (listZone === 'programmes' ? t('hintSchedule') : t('hintChannels'))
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
        {infoUntil > 0 && <InfoCard channel={channel} now={prog ?? now} ending={infoClosing} />}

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
            onSelectProgramme={selectProgramme}
            onZoneChange={setListZone}
            playingProgramme={prog}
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
            onOpenPairing={() => { setPanel('none'); setPairingOpen(true) }}
            onOpenUpdate={() => { setPanel('none'); setUpdateOpen(true) }}
            onExitApp={exitSupported ? openExit : undefined}
          />
        )}

        <PairingPanel open={pairingOpen} onClose={() => setPairingOpen(false)} />
        <UpdatePanel open={updateOpen} onClose={() => setUpdateOpen(false)} actionRef={updateActionRef} />
        <ExitConfirm open={exitOpen} choice={exitChoice} onCancel={closeExit} onConfirm={confirmExit} />

        {numberInput && (
          <div className="pointer-events-none absolute left-1/2 top-[12%] z-40 -translate-x-1/2 rounded-[0.55em] border border-surface-3 bg-surface-1/95 px-[0.8em] py-[0.35em] font-mono text-[2.2em] leading-none tabular-nums text-ink-1 shadow-lg backdrop-blur-sm">
            {numberInput}
          </div>
        )}

        <TvBottomHud
          visible={infoUntil > 0 || panel !== 'none'}
          ending={infoClosing && panel === 'none'}
          hint={hint}
          timeline={
            infoUntil > 0 && prog && panel === 'none' ? (
              <div className="flex items-center gap-[0.8em] font-mono text-[0.95em] leading-none tabular-nums text-ink-1/85">
                <span>{fmtTime(prog.start)}</span>
                <span className="min-w-0 flex-1">
                  <TimelineBar seg={timelineFor(prog, api.progPos, api.lagSec, api.archiveDepth)} />
                </span>
                <span>{fmtTime(prog.stop)}</span>
              </div>
            ) : undefined
          }
        />
      </>
    )
  }, [channel, now, panel, programmes, restOfDay, infoUntil, infoClosing, focusResetKey, hint, numberInput,
      pairingOpen, updateOpen, exitOpen, exitChoice, exitSupported, selectChannel, selectProgramme, closePanel, openChannels, openProgramme, openMenu, openExit, closeExit, confirmExit, toggleFullscreen, setPanel, setTimeshift, listZone])

  return (
    <div className="relative h-full w-full overflow-hidden bg-black">
      {/* видео занимает весь экран; все плашки и панели — оверлеи поверх
          картинки и не меняют её размер */}
      <VideoPlayer
        src={channel.streamUrl}
        title={channel.name}
        subtitle={now ? `${fmtTime(now.start)}–${fmtTime(now.stop)} · ${now.title}` : undefined}
        forceLive={channel.source === 'real'}
        archiveSeconds={archiveDepth}
        programmes={programmes}
        startAt={timeshiftStart}
        onLive={clearTimeshift}
        tv
      >
        {renderPanels}
      </VideoPlayer>
    </div>
  )
}

/** Каналы для стрелок ↑↓: как в списке панели — без взрослых каналов. */
function useChannelList(): Channel[] {
  const channels = useChannels((s) => s.channels)
  return channels.filter((c) => !c.adult)
}
