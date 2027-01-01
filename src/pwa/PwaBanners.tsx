import { Download, RefreshCw, X } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui'
import { IosInstallSteps } from './IosInstallSteps'
import { usePwa } from './PwaProvider'

/** Update notice (any screen) and one-time install offer. Both are dismissible and never block the app. */
export function PwaBanners() {
  const { updateReady, applyUpdate, showInstallBanner, install, promptInstall, dismissInstallBanner } = usePwa()
  const [applying, setApplying] = useState(false)
  const [steps, setSteps] = useState(false)

  return (
    <>
      {updateReady && (
        <div
          role="status"
          className="anim-scrim fixed inset-x-0 top-0 z-[85] flex justify-center px-4 pt-[calc(0.75rem+env(safe-area-inset-top))]"
        >
          <div className="flex w-full max-w-md items-center gap-3 rounded-lg border-2 border-raised bg-surface p-3 pl-4 shadow-[var(--clay)]">
            <RefreshCw size={20} strokeWidth={2.25} className="shrink-0 text-avo" aria-hidden="true" />
            <p className="min-w-0 flex-1 text-sm font-bold text-ink">A new version is ready.</p>
            <Button
              variant="primary"
              loading={applying}
              onClick={() => {
                setApplying(true)
                void applyUpdate()
              }}
            >
              Update
            </Button>
          </div>
        </div>
      )}

      {showInstallBanner && !updateReady && (
        <div className="anim-scrim fixed inset-x-0 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-[45] flex justify-center px-4 lg:hidden">
          <div className="w-full max-w-md rounded-lg border-2 border-raised bg-surface p-3 pl-4 shadow-[var(--clay)]">
            <div className="flex items-center gap-3">
              <Download size={20} strokeWidth={2.25} className="shrink-0 text-avo" aria-hidden="true" />
              <p className="min-w-0 flex-1 text-sm font-bold text-ink">Install Bok-Bok Peso Tracker on your phone for one-tap logging.</p>
              <button
                type="button"
                aria-label="Dismiss"
                onClick={dismissInstallBanner}
                className="flex size-10 shrink-0 items-center justify-center rounded-full text-ink-2 hover:bg-sunken"
              >
                <X size={18} strokeWidth={2} aria-hidden="true" />
              </button>
            </div>
            <Button
              variant="primary"
              className="mt-3 w-full"
              onClick={() => (install === 'prompt' ? void promptInstall() : setSteps(true))}
            >
              {install === 'prompt' ? 'Install' : 'How to install'}
            </Button>
          </div>
        </div>
      )}
      <IosInstallSteps open={steps} onOpenChange={setSteps} />
    </>
  )
}
