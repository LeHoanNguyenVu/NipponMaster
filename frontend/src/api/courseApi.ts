import axiosClient from './axiosClient';

export type CourseItemType =
  | 'ANNOUNCEMENT'
  | 'FILE'
  | 'LINK'
  | 'QUIZ'
  | 'ASSIGNMENT'
  | 'MEET_LINK'
  | 'SYSTEM_RESOURCE';

export interface CourseCard {
  id: number;
  name: string;
  description?: string | null;
  courseCode?: string | null;
  semester?: string | null;
  jlptLevel: string;
  coverTheme: string;
  enrollmentMode: 'PUBLIC' | 'CODE_ONLY' | 'CLOSED' | string;
  status: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED' | string;
  joinCode?: string | null;
  defaultMeetUrl?: string | null;
  teacherId: number;
  teacherName: string;
  teacherEmail?: string | null;
  teacherAvatarUrl?: string | null;
  studentCount: number;
  maxStudents: number;
  enrolled: boolean;
  isStarred: boolean;
  completedItems: number;
  totalItems: number;
  progressPercent: number;
  isOwner: boolean;
  priceVnd: number;
  createdAt?: string | null;
}

export interface CourseItem {
  id: number;
  sectionId: number;
  classroomId: number;
  itemType: CourseItemType;
  title: string;
  content?: string | null;
  fileUrl?: string | null;
  fileName?: string | null;
  fileExt?: string | null;
  fileSizeBytes?: number | null;
  externalUrl?: string | null;
  linkedEntityId?: number | null;
  linkedEntityType?: string | null;
  sortOrder: number;
  visible: boolean;
  completed: boolean;
  createdAt?: string | null;
}

export interface CourseSection {
  id: number;
  classroomId: number;
  title: string;
  summary?: string | null;
  sortOrder: number;
  visible: boolean;
  items: CourseItem[];
}

export interface CourseParticipant {
  enrollmentId: number;
  studentId: number;
  fullName: string;
  email: string;
  avatarUrl?: string | null;
  jlptLevel?: string | null;
  completedItems: number;
  totalItems: number;
  progressPercent: number;
  joinedAt?: string | null;
}

export interface CourseDetail {
  course: CourseCard;
  sections: CourseSection[];
  participants: CourseParticipant[];
}

export interface SystemResourceOption {
  type: 'READING' | 'EXAM' | 'GRAMMAR' | 'KANJI';
  id: number;
  title: string;
  subtitle?: string | null;
  jlptLevel?: string | null;
  route: string;
}

export interface UploadedMaterial {
  fileUrl: string;
  fileName: string;
  fileExt: string;
  contentType: string;
  fileSizeBytes: number;
}

export interface UpsertCoursePayload {
  name: string;
  description?: string;
  courseCode?: string;
  semester?: string;
  jlptLevel?: string;
  coverTheme?: string;
  enrollmentMode?: string;
  status?: string;
  maxStudents?: number;
  defaultMeetUrl?: string;
  priceVnd?: number;
}

export interface CoursePaymentRecord {
  id: number;
  classroomId: number;
  classroomName: string;
  studentId: number;
  studentName: string;
  studentEmail?: string | null;
  amountVnd: number;
  platformFeeRate: number;
  platformFeeVnd: number;
  teacherNetVnd: number;
  paymentMethod: string;
  status: string;
  createdAt?: string | null;
}

export interface CourseRevenueBreakdown {
  classroomId: number;
  classroomName: string;
  priceVnd: number;
  paidStudents: number;
  grossVnd: number;
  platformFeeVnd: number;
  teacherNetVnd: number;
}

export interface TeacherRevenueSummary {
  grossRevenueVnd: number;
  platformFeeVnd: number;
  teacherNetRevenueVnd: number;
  platformFeeRate: number;
  totalPaidEnrollments: number;
  courses: CourseRevenueBreakdown[];
  recentPayments: CoursePaymentRecord[];
}

export interface CheckoutCourseResponse {
  mode: string;
  message: string;
  course: CourseCard;
  payment?: CoursePaymentRecord | null;
  paymentUrl?: string | null;
  txnRef?: string | null;
}

export interface UpsertSectionPayload {
  title: string;
  summary?: string;
  visible?: boolean;
}

export interface UpsertItemPayload {
  itemType: CourseItemType;
  title: string;
  content?: string;
  fileUrl?: string | null;
  fileName?: string | null;
  fileExt?: string | null;
  fileSizeBytes?: number | null;
  externalUrl?: string | null;
  linkedEntityId?: number | null;
  linkedEntityType?: string | null;
  visible?: boolean;
}

function unwrap<T>(res: any): T {
  if (res && typeof res === 'object' && 'data' in res) {
    return res.data as T;
  }
  return res as T;
}

export const courseApi = {
  // --- Student & Shared ---
  async listCatalog(params?: { q?: string; level?: string; page?: number; size?: number }): Promise<CourseCard[]> {
    const res = await axiosClient.get('/courses/catalog', { params });
    return unwrap<CourseCard[]>(res) ?? [];
  },

  async listMyCourses(params?: { filter?: 'all' | 'starred'; q?: string; sort?: 'recent' | 'name' }): Promise<CourseCard[]> {
    const res = await axiosClient.get('/courses/my', { params });
    return unwrap<CourseCard[]>(res) ?? [];
  },

  async enrollPublic(classroomId: number): Promise<CourseCard> {
    const res = await axiosClient.post(`/courses/${classroomId}/enroll`);
    return unwrap<CourseCard>(res);
  },

  async checkoutCourse(
    classroomId: number,
    payload?: { joinCode?: string; paymentMethod?: string }
  ): Promise<CheckoutCourseResponse> {
    const res = await axiosClient.post(`/courses/${classroomId}/checkout`, payload || {});
    return unwrap<CheckoutCourseResponse>(res);
  },

  async getTeacherRevenue(): Promise<TeacherRevenueSummary> {
    const res = await axiosClient.get('/teacher/revenue');
    return unwrap<TeacherRevenueSummary>(res);
  },

  async enrollByCode(joinCode: string): Promise<CourseCard> {
    const res = await axiosClient.post('/courses/enroll-by-code', { joinCode });
    return unwrap<CourseCard>(res);
  },

  async unenroll(classroomId: number): Promise<void> {
    await axiosClient.delete(`/courses/${classroomId}/enroll`);
  },

  async toggleStar(classroomId: number): Promise<boolean> {
    const res = await axiosClient.patch(`/courses/${classroomId}/star`);
    return Boolean(unwrap<{ isStarred: boolean }>(res)?.isStarred);
  },

  async getCourseDetail(classroomId: number, previewAsStudent = false): Promise<CourseDetail> {
    const res = await axiosClient.get(`/courses/${classroomId}`, {
      params: previewAsStudent ? { previewAsStudent: true } : undefined,
    });
    return unwrap<CourseDetail>(res);
  },

  async toggleItemCompletion(itemId: number, completed: boolean): Promise<boolean> {
    const res = await axiosClient.post(`/courses/items/${itemId}/completion`, { completed });
    return Boolean(unwrap<{ completed: boolean }>(res)?.completed);
  },

  // --- Teacher Management ---
  async createCourse(payload: UpsertCoursePayload): Promise<CourseCard> {
    const res = await axiosClient.post('/teacher/courses', payload);
    return unwrap<CourseCard>(res);
  },

  async updateCourse(classroomId: number, payload: UpsertCoursePayload): Promise<CourseCard> {
    const res = await axiosClient.put(`/teacher/courses/${classroomId}`, payload);
    return unwrap<CourseCard>(res);
  },

  async deleteCourse(classroomId: number): Promise<void> {
    await axiosClient.delete(`/teacher/courses/${classroomId}`);
  },

  async createSection(classroomId: number, payload: UpsertSectionPayload): Promise<CourseSection> {
    const res = await axiosClient.post(`/teacher/courses/${classroomId}/sections`, payload);
    return unwrap<CourseSection>(res);
  },

  async updateSection(sectionId: number, payload: UpsertSectionPayload): Promise<CourseSection> {
    const res = await axiosClient.put(`/teacher/courses/sections/${sectionId}`, payload);
    return unwrap<CourseSection>(res);
  },

  async deleteSection(sectionId: number): Promise<void> {
    await axiosClient.delete(`/teacher/courses/sections/${sectionId}`);
  },

  async reorderSections(classroomId: number, orderedIds: number[]): Promise<void> {
    await axiosClient.put(`/teacher/courses/${classroomId}/sections/reorder`, { orderedIds });
  },

  async createItem(sectionId: number, payload: UpsertItemPayload): Promise<CourseItem> {
    const res = await axiosClient.post(`/teacher/courses/sections/${sectionId}/items`, payload);
    return unwrap<CourseItem>(res);
  },

  async updateItem(itemId: number, payload: UpsertItemPayload): Promise<CourseItem> {
    const res = await axiosClient.put(`/teacher/courses/items/${itemId}`, payload);
    return unwrap<CourseItem>(res);
  },

  async deleteItem(itemId: number): Promise<void> {
    await axiosClient.delete(`/teacher/courses/items/${itemId}`);
  },

  async reorderItems(sectionId: number, orderedIds: number[]): Promise<void> {
    await axiosClient.put(`/teacher/courses/sections/${sectionId}/items/reorder`, { orderedIds });
  },

  async uploadMaterial(classroomId: number, file: File): Promise<UploadedMaterial> {
    const form = new FormData();
    form.append('file', file);
    const res = await axiosClient.post(`/teacher/courses/${classroomId}/materials/upload`, form, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return unwrap<UploadedMaterial>(res);
  },

  async addParticipant(classroomId: number, email: string): Promise<CourseParticipant[]> {
    const res = await axiosClient.post(`/teacher/courses/${classroomId}/participants`, { email });
    return unwrap<CourseParticipant[]>(res) ?? [];
  },

  async removeParticipant(classroomId: number, studentId: number): Promise<void> {
    await axiosClient.delete(`/teacher/courses/${classroomId}/participants/${studentId}`);
  },

  async searchSystemResources(type: 'READING' | 'EXAM' | 'GRAMMAR' | 'KANJI', q = ''): Promise<SystemResourceOption[]> {
    const res = await axiosClient.get('/teacher/courses/system-resources', {
      params: { type, q, limit: 20 },
    });
    return unwrap<SystemResourceOption[]>(res) ?? [];
  },
};
