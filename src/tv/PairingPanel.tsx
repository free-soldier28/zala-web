import { useEffect, useState } from 'react'
import { useT } from '../i18n'
import { generatePairingCode, getNativeBridge } from '../remote/native'

interface Props {
  open: boolean
  onClose(): void
}

/**
 * Окно сопряжения на телевизоре: показывает временный код, который
 * аддон ZALA Control в Home Assistant вводит у себя и после этого
 * подключается к локальному серверу ТВ с постоянным токеном.
 */
export function PairingPanel({ open, onClose }: Props) {
  const t = useT()
  const [code, setCode] = useState('')
  const [nativeAvailable, setNativeAvailable] = useState(true)
  const [paired, setPaired] = useState(false)

  useEffect(() => {
    if (!open) return
    const bridge = getNativeBridge()
    setNativeAvailable(Boolean(bridge))
    const next = generatePairingCode()
    setCode(next)
    if (!bridge) return

    bridge.setPairingCode(next)
    setPaired(bridge.isPaired())

    const w = window as unknown as { __zalaPaired?: () => void; __zalaUnpaired?: () => void }
    const onPaired = () => setPaired(true)
    const onUnpaired = () => setPaired(false)
    w.__zalaPaired = onPaired
    w.__zalaUnpaired = onUnpaired
    const timer = window.setInterval(() => setPaired(bridge.isPaired()), 1000)

    return () => {
      window.clearInterval(timer)
      bridge.clearPairingCode()
      if (w.__zalaPaired === onPaired) delete w.__zalaPaired
      if (w.__zalaUnpaired === onUnpaired) delete w.__zalaUnpaired
    }
  }, [open])

  if (!open) return null

  return (
    <div className="absolute inset-0 z-50 grid place-items-center bg-black/80 p-[2em] backdrop-blur-sm" role="dialog" aria-label={t('pairingTitle')}>
      <div className="w-full max-w-[26em] rounded-[0.7em] border border-white/15 bg-[#12171e] p-[1.4em] text-center shadow-2xl">
        <h2 className="text-[1.35em] font-semibold text-white">{t('pairingTitle')}</h2>
        {nativeAvailable ? (
          <>
            <p className="mt-[0.8em] text-[0.9em] uppercase tracking-[0.12em] text-white/55">{t('pairingCodeLabel')}</p>
            <div className="my-[0.35em] font-mono text-[2.8em] leading-none tracking-[0.25em] text-white tabular-nums">{code}</div>
            <p className="text-[0.92em] leading-snug text-white/65">{t('pairingHint')}</p>
            <p className={`mt-[0.7em] text-[1.05em] font-semibold ${paired ? 'text-[#3ecf8e]' : 'text-white/80'}`}>
              {paired ? t('pairingConnected') : t('pairingWaiting')}
            </p>
          </>
        ) : (
          <p className="mt-[0.8em] text-[0.95em] leading-snug text-white/70">{t('pairingNoNative')}</p>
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
