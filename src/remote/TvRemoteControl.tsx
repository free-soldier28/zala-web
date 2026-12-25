import { useEffect, useRef } from 'react'
import type { Route } from '../layouts/MainLayout'
import { useChannels } from '../store/channels'
import { usePlayer } from '../store/player'
import { useFavorites } from '../store/favorites'
import { useLang } from '../i18n'
import { pickChannel, stepChannelIn } from '../tv/playback'
import { executeRemoteCommand, type RemoteTarget } from './commands'
import { useRemoteControl } from './useRemoteControl'
import {
  deferRemoteCommand,
  remoteScreen,
  setRemoteCommandFlusher,
} from './tvScreen'

interface Props {
  route: Route
  navigate(route: Route): void
}

/**
 * Подключение телевизионного интерфейса к управлению (Алиса/API). Живёт на
 * уровне App и остаётся смонтированным на всех маршрутах ТВ.
 *
 * Пока на экране плеер, команды исполняет он сам — через зарегистрированный
 * экран (tvScreen), теми же обработчиками, что и кнопки пульта. На остальных
 * страницах плеера нет: каналы включаются напрямую через сторы с возвратом
 * к просмотру, команды плеера (play/pause/громкость) ждут его появления,
 * «назад» — это возврат к просмотру.
 */
export function TvRemoteControl({ route, navigate }: Props): null {
  const channels = useChannels((s) => s.channels)
  const currentChannelId = usePlayer((s) => s.currentChannelId)
  const routeRef = useRef(route)
  routeRef.current = route
  const navigateRef = useRef(navigate)
  navigateRef.current = navigate

  // те же данные, что видит плеер: каталог без взрослых каналов и текущий канал
  const catalog = channels.filter((c) => !c.adult)
  const current = channels.find((c) => c.id === currentChannelId)

  /** Плеера нет на экране: после команды возвращаемся к просмотру. */
  const backToPlayer = () => {
    if (routeRef.current !== 'player') navigateRef.current('player')
  }

  const target: RemoteTarget = {
    channels: catalog,
    current,
    getApi: () => remoteScreen()?.getApi() ?? null,
    selectChannel: (channel) => {
      const screen = remoteScreen()
      if (screen) {
        screen.selectChannel(channel)
        return
      }
      pickChannel(channel, usePlayer.getState().setChannel)
      backToPlayer()
    },
    stepChannel: (delta) => {
      const screen = remoteScreen()
      if (screen) {
        screen.stepChannel(delta)
        return
      }
      const next = stepChannelIn(catalog, usePlayer.getState().currentChannelId, delta)
      if (!next) return
      pickChannel(next, usePlayer.getState().setChannel)
      backToPlayer()
    },
    deferCommand: deferRemoteCommand,
    back: () => {
      const screen = remoteScreen()
      if (screen) {
        screen.back()
        return true
      }
      if (routeRef.current === 'player') return false
      navigateRef.current('player')
      return true
    },
    getLanguage: () => useLang.getState().lang,
    setLanguage: (lang) => useLang.getState().setLang(lang),
    isFavorite: (id) => useFavorites.getState().has(id),
    addFavorite: (id) => useFavorites.getState().add(id),
    removeFavorite: (id) => useFavorites.getState().remove(id),
  }
  const targetRef = useRef(target)
  targetRef.current = target

  const control = useRemoteControl(target)

  // команды, пришедшие без плеера, исполняются, когда он снова на экране
  // (сам flusher заодно выполняет то, что накопилось до его регистрации)
  useEffect(() => {
    setRemoteCommandFlusher((commands) => {
      for (const cmd of commands) executeRemoteCommand(cmd, targetRef.current)
      control.report()
    })
    return () => setRemoteCommandFlusher(null)
  }, [control])

  return null
}
