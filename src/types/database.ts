export type UserRole = 'student' | 'supervisor' | 'teacher' | 'admin'

export type UserGender = 'male' | 'female'

export type SubmissionStatus =
  | 'pending'
  | 'supervisor_checked'
  | 'approved'
  | 'needs_revision'

export type AnnouncementType = 'info' | 'urgent'

export type NotificationType =
  | 'new_lesson'
  | 'new_submission'
  | 'submission_reviewed'
  | 'password_reset'
  | 'general'

export interface Profile {
  id: string
  full_name: string
  phone: string
  role: UserRole
  gender?: UserGender
  is_active: boolean
  can_manage_curriculum?: boolean
  assigned_teacher_id: string | null
  points: number
  current_streak: number
  last_activity_date: string | null
  created_at: string
}

export interface Course {
  id: string
  title: string
  description: string
  category: string
  thumbnail_url: string | null
  created_at: string
}

export interface Chapter {
  id: string
  sort_order: number
  title: string
  description: string
  thumbnail_url: string | null
  created_at: string
}

export interface ChapterSubscription {
  id: string
  user_id: string
  chapter_id: string
  created_at: string
}

export type LessonAttachmentType = 'pdf' | 'image' | 'link'

export type CurriculumItemType = 'lesson' | 'assignment'

export interface LessonAttachment {
  id: string
  title: string
  type: LessonAttachmentType
  url: string
}

export interface Lesson {
  id: string
  chapter_id: string | null
  course_id: string | null
  level_order: number
  order_index: number
  title: string
  description: string
  video_url: string | null
  audio_url: string | null
  thumbnail_url: string | null
  requires_recitation: boolean
  has_assignment: boolean
  item_type?: CurriculumItemType
  required_lesson_ids?: string[]
  attachments: LessonAttachment[]
  quran_text: string
  tajweed_rules_summary: string
  created_at: string
}

export interface LessonProgress {
  id: string
  user_id: string
  lesson_id: string
  progress_percent: number
  completed: boolean
  updated_at: string
}

export type TajweedNoteCategory =
  | 'مخارج الحروف'
  | 'الغنة'
  | 'المدود'
  | 'أحكام التجويد'
  | 'الوقف والابتداء'
  | 'ملاحظات عامة'

export interface TimestampComment {
  time: number
  comment: string
  author_name: string
  category?: TajweedNoteCategory
}

export interface Submission {
  id: string
  student_id: string
  lesson_id: string
  audio_url: string | null
  duration_seconds: number
  status: SubmissionStatus
  reviewed_by: string | null
  reviewer_role: string | null
  teacher_audio_url: string | null
  teacher_notes: string | null
  timestamp_comments: TimestampComment[]
  score: number | null
  audio_expired: boolean
  locked_by: string | null
  locked_by_name: string | null
  locked_at: string | null
  reviewed_at: string | null
  created_at: string
  student?: Pick<Profile, 'id' | 'full_name' | 'phone' | 'points' | 'gender'> | null
  lesson?: Pick<Lesson, 'id' | 'title' | 'level_order' | 'chapter_id'> | null
  reviewer?: Pick<Profile, 'id' | 'full_name' | 'role' | 'gender'> | null
}

export interface StudentGrade {
  id: string
  student_id: string
  lesson_id: string
  score: number
  max_score: number
  status: 'approved' | 'needs_revision' | 'supervisor_checked'
  notes: string | null
  graded_by: string | null
  graded_at: string
  student?: Pick<Profile, 'id' | 'full_name' | 'phone' | 'points' | 'gender'> | null
  lesson?: Pick<Lesson, 'id' | 'title' | 'level_order' | 'chapter_id'> | null
  grader?: Pick<Profile, 'id' | 'full_name' | 'role' | 'gender'> | null
}

export interface Announcement {
  id: string
  author_id: string
  title: string
  message: string
  type: AnnouncementType
  is_active: boolean
  expires_at: string | null
  created_at: string
  author?: Pick<Profile, 'id' | 'full_name' | 'role'> | null
}

export interface PlatformAlertLink {
  id: string
  label: string
  url: string
}

export interface PlatformAlert {
  id: string
  title: string
  message: string
  bg_color: string
  text_color: string
  accent_color: string
  links: PlatformAlertLink[]
  is_active: boolean
  expires_at: string | null
  created_at: string
}

export interface AppNotification {
  id: string
  recipient_id: string
  title: string
  message: string
  type: NotificationType
  related_id: string | null
  is_read: boolean
  created_at: string
}
