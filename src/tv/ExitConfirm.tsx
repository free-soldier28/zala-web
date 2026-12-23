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
    'min-w-[6.6em] rounded-[0.42em] px-[1.1em] py-[0.48em] text-[0.95em] transition focus:outline-none'

  return (
    <div
      className="absolute inset-0 z-50 grid place-items-center bg-black/80 p-[2em] backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={t('exitConfirmTitle')}
    >
      <div className="w-full max-w-[24em] rounded-[0.65em] border border-white/15 bg-[#12171e] px-[1.3em] pb-[1.3em] pt-[1.35em] text-center shadow-2xl">
        <h2 className="text-[1.25em] font-semibold leading-[1.2] tracking-[-0.01em] text-white">{t('exitConfirmTitle')}</h2>
        <p className="mx-auto mt-[0.55em] max-w-[32em] text-[0.48em] leading-[1.45] text-white/60">{t('exitConfirmText')}</p>
        <div className="mt-[1.05em] flex justify-center gap-[0.65em]">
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
                ? 'bg-white font-semibold text-black ring-2 ring-white'
                : 'bg-white/10 text-white/80 hover:bg-white/15'
            }`}
          >
            {t('exitConfirmOk')}
          </button>
        </div>
      </div>
    </div>
  )
}
