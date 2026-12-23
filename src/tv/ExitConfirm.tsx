import { useT } from '../i18n'

export type ExitChoice = 'cancel' | 'exit'

interface Props {
  open: boolean
  choice: ExitChoice
  onCancel(): void
  onConfirm(): void
}

/**
 * Подтверждение полного закрытия приложения. По умолчанию выбран «Отмена»:
 * чтобы выйти, пользователь должен явно переключиться на «Закрыть» и нажать OK.
 */
export function ExitConfirm({ open, choice, onCancel, onConfirm }: Props) {
  const t = useT()
  if (!open) return null

  const buttonBase =
    'min-w-[7em] rounded-[0.45em] px-[1.2em] py-[0.55em] text-[1em] transition focus:outline-none'

  return (
    <div
      className="absolute inset-0 z-50 grid place-items-center bg-black/80 p-[2em] backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={t('exitConfirmTitle')}
    >
      <div className="w-full max-w-[28em] rounded-[0.7em] border border-white/15 bg-[#12171e] p-[1.4em] text-center shadow-2xl">
        <h2 className="text-[1.35em] font-semibold text-white">{t('exitConfirmTitle')}</h2>
        <p className="mt-[0.7em] text-[0.95em] leading-snug text-white/70">{t('exitConfirmText')}</p>
        <div className="mt-[1.1em] flex justify-center gap-[0.7em]">
          <button
            type="button"
            onClick={onCancel}
            className={`${buttonBase} ${
              choice === 'cancel'
                ? 'bg-white font-semibold text-black ring-2 ring-white'
                : 'bg-white/10 text-white/80 hover:bg-white/15'
            }`}
          >
            {t('exitConfirmCancel')}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={`${buttonBase} ${
              choice === 'exit'
                ? 'bg-[#b3261e] font-semibold text-white ring-2 ring-white'
                : 'bg-[#b3261e]/60 text-white/85 hover:bg-[#b3261e]/80'
            }`}
          >
            {t('exitConfirmOk')}
          </button>
        </div>
        <p className="mt-[0.9em] text-[0.82em] text-white/45">{t('exitConfirmHint')}</p>
      </div>
    </div>
  )
}
