import type { Lesson, Profile, StudentGrade, Submission } from '../types/database'
import { CorrectionsView } from './CorrectionsView'

interface StudentDashboardProps {
  currentUser: Profile
  lessons: Lesson[]
  submissions: Submission[]
  grades: StudentGrade[]
  isLoading: boolean
  announcementRefreshKey: number
  onGoToLessons: () => void
}

/**
 * Legacy compatibility wrapper delegating to the unified CorrectionsView.
 */
export function StudentDashboard({
  currentUser,
  submissions,
  grades,
  isLoading,
  onGoToLessons,
}: StudentDashboardProps) {
  return (
    <CorrectionsView
      currentUser={currentUser}
      submissions={submissions}
      grades={grades}
      isLoading={isLoading}
      onGoToAssignments={() => onGoToLessons()}
    />
  )
}
