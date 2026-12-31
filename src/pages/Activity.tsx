import { PageTitle } from '@/components/ui'
import { ActivityView } from '@/features/activity/ActivityView'

export function Activity() {
  return (
    <div className="rise">
      <PageTitle>History</PageTitle>
      <ActivityView />
    </div>
  )
}
