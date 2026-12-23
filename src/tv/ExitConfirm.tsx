import { useT } from '../i18n'
import { TvModal } from './TvModal'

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
    <TvModal label={t('exitConfirmTitle')} className="max-w-[24em] rounded-[0.65em] px-[1.3em] pb-[1.3em] pt-[1.35em] text-center">
      <h2 className="text-[1.25em] font-semibold leading-[1.2] tracking-[-0.01em] text-ink-1">{t('exitConfirmTitle')}</h2>
        <p className="mx-auto mt-[0.55em] max-w-[32em] text-[0.48em] leading-[1.45] text-ink-2">{t('exitConfirmText')}</p>
        <div className="mt-[1.05em] flex justify-center gap-[0.65em]">
          <button
            type="button"
            onClick={onCancel}
            className={`${buttonBase} ${
              choice === 'cancel'
                ? 'bg-ink-1 font-semibold text-surface ring-2 ring-ink-1'
                : 'bg-surface-2 text-ink-2 hover:bg-surface-3'
            }`}
          >
            {t('exitConfirmCancel')}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={`${buttonBase} ${
              choice === 'exit'
                ? 'bg-ink-1 font-semibold text-surface ring-2 ring-ink-1'
                : 'bg-surface-2 text-ink-2 hover:bg-surface-3'
            }`}
          >
            {t('exitConfirmOk')}
          </button>
        </div>
      </TvModal>
  )
}
