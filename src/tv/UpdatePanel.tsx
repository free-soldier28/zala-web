import { useEffect, useRef, useState, type MutableRefObject } from 'react'
import { useT } from '../i18n'
import { getNativeUpdater } from '../remote/native'
import { normalizeUpdateStatus, parseVersionInfo, type UpdateStatus, type VersionInfo } from '../remote/update'

interface Props {
  open: boolean
  onClose(): void
  /** TvStage читает отсюда действие по OK (запуск установки, когда доступно обновление) */
  actionRef?: MutableRefObject<(() => void) | null>
}

/**
 * Окно обновления APK: проверяет version.json в GitHub-релизе tv-apk,
 * сравнивает versionCode с установленным и по OK запускает загрузку
 * и системный установщик Android TV.
 */
export function UpdatePanel({ open, onClose, actionRef }: Props) {
  const t = useT()
  const [noNative, setNoNative] = useState(false)
  const [current, setCurrent] = useState<VersionInfo | null>(null)
  const [status, setStatus] = useState<UpdateStatus | null>(null)
  const innerRef = useRef<(() => void) | null>(null)
  const action = actionRef ?? innerRef

  useEffect(() => {
    if (!open) return
    const updater = getNativeUpdater()
    setStatus(null)
    setCurrent(null)
    setNoNative(!updater)
    action.current = null
    if (!updater) return

    setCurrent(parseVersionInfo(updater.getVersionInfo()))
    const w = window as unknown as { __zalaUpdateStatus?: (raw: unknown) => void }
    const onStatus = (raw: unknown) => {
      const next = normalizeUpdateStatus(raw)
      if (!next) return
      setStatus(next)
      if (next.current) setCurrent(next.current)
      if (next.state === 'available' && next.downloadUrl) {
        const url = next.downloadUrl
        action.current = () => {
          action.current = null
          setStatus({ state: 'downloading', progress: 0 })
          try {
            updater.installUpdate(url)
          } catch {
            setStatus({ state: 'error', error: t('updateError') })
          }
        }
      } else {
        action.current = null
      }
    }
    w.__zalaUpdateStatus = onStatus
    setStatus({ state: 'checking' })
    try {
      updater.checkUpdate()
    } catch {
      setStatus({ state: 'error', error: t('updateError') })
    }

    return () => {
      if (w.__zalaUpdateStatus === onStatus) delete w.__zalaUpdateStatus
      action.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  if (!open) return null

  let line = ''
  if (noNative) line = t('updateNoNative')
  else if (status) {
    switch (status.state) {
      case 'checking': line = t('updateChecking'); break
      case 'latest': line = t('updateLatest'); break
      case 'available': line = `${t('updateAvailable')}: ${status.latest?.versionName || ''}`; break
      case 'downloading': line = `${t('updateDownloading')}${status.progress != null ? ` ${status.progress}%` : ''}`; break
      case 'installing': line = t('updateInstalling'); break
      case 'permission': line = t('updatePermission'); break
      case 'error': line = status.error || t('updateError'); break
    }
  }

  return (
    <div className="absolute inset-0 z-50 grid place-items-center bg-black/80 p-[2em] backdrop-blur-sm" role="dialog" aria-label={t('updateTitle')}>
      <div className="w-full max-w-[24em] rounded-[0.7em] border border-white/15 bg-[#12171e] p-[1.4em] text-center shadow-2xl">
        <h2 className="text-[1.35em] font-semibold text-white">{t('updateTitle')}</h2>
        {current && (
          <p className="mt-[0.5em] text-[0.9em] text-white/60">
            {t('updateCurrent')}: {current.versionName || current.versionCode}
          </p>
        )}
        <p className="mt-[0.8em] min-h-[2.4em] text-[1.02em] leading-snug text-white/85">{line}</p>
        {status?.state === 'available' && (
          <p className="text-[0.95em] font-semibold text-[#3ecf8e]">{t('updateInstallHint')}</p>
        )}
        <button
          type="button"
          onClick={onClose}
          className="mt-[0.9em] rounded-[0.45em] bg-white/10 px-[1em] py-[0.4em] text-[0.9em] text-white/75 transition hover:bg-white/15"
        >
          {t('pairingClose')}
        </button>
      </div>
    </div>
  )
}
