import { Sheet } from '@/components/Sheet'

/** iOS Safari has no install API, so the only honest option is to show the steps. */
export function IosInstallSteps({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title="Install on iPhone" description="Steps to add Bok-Bok Peso Tracker to the Home Screen">
      <ol className="list-decimal space-y-3 px-5 pb-8 pl-10 pt-2 text-[15px] font-bold text-ink">
        <li>Open this page in Safari.</li>
        <li>Tap the Share button in the toolbar.</li>
        <li>Scroll down and tap “Add to Home Screen”.</li>
        <li>Tap Add. Bok-Bok Peso Tracker now opens like an app.</li>
      </ol>
    </Sheet>
  )
}
