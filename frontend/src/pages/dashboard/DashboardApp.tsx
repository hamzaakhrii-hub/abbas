import type { ReactNode } from 'react';
import { LuCalendarRange, LuListTodo, LuDatabaseBackup, LuCalendarOff, LuMessageSquareWarning, LuUserCheck, LuArrowUpRight, LuIdCard, LuActivity, LuBookOpen, LuCalendarCheck, LuCalendarDays, LuClipboardCheck, LuFileSpreadsheet, LuFileText, LuGraduationCap, LuImage, LuLayoutDashboard, LuMail, LuMegaphone, LuMessageSquare, LuNotebookPen, LuSchool, LuSettings, LuUser, LuUserPlus, LuUsers, LuWallet, LuZap, LuAward, LuHeartHandshake } from 'react-icons/lu';
import { matchPath, useLocation } from '../../lib/router';
import type { User } from '../../lib/auth';
import { DashboardLayout, type NavItem } from './Layout';
import { MyTimetablePage, NoticesFeed, ProfilePage, StudentDetail } from './shared';
import { AttendanceManager, ClassRoster, HomeworkManager, MarksEntry, MaterialsManager, ResultSheets } from './staff';
import { AdminHome } from './admin/AdminHome';
import { ParentsPage, StudentsPage, TeachersPage } from './admin/people';
import { ClassesAdminPage, ExamsAdminPage, TimetableAdminPage } from './admin/academics';
import { AdmissionsAdminPage, AnnouncementsAdminPage, FeesAdminPage } from './admin/operations';
import { ActivityPage, AutomationPage, BackupPage, GalleryAdminPage, MessagesPage, ReportsPage, SettingsPage } from './admin/system';
import { ParentDataPage, ParentHome, StudentDataPage, StudentHome, StudentProfilePage, TeacherHome } from './portals';
import { EmptyState, Card } from '../../components/ui';
import { CalendarPage, TodoPage } from './planner';
import { CertificatesPage, ComplaintsPage, LeavePage, MyStaffAttendancePage, PromotionPage, StaffAttendancePage } from './schoolops';

type Routes = [string, (p: Record<string, string>) => ReactNode][];

const NAV: Record<User['role'], NavItem[]> = {
  admin: [
    { to: '/admin', label: 'Dashboard', icon: LuLayoutDashboard, tab: true, short: 'Home' },
    { to: '/admin/students', label: 'Students', icon: LuUsers, section: 'People', tab: true },
    { to: '/admin/teachers', label: 'Teachers', icon: LuGraduationCap, section: 'People' },
    { to: '/admin/parents', label: 'Parents', icon: LuHeartHandshake, section: 'People' },
    { to: '/admin/admissions', label: 'Admissions', icon: LuUserPlus, section: 'People' },
    { to: '/admin/staff-attendance', label: 'Staff Attendance', icon: LuUserCheck, section: 'People', short: 'Staff' },
    { to: '/admin/leave', label: 'Leave Requests', icon: LuCalendarOff, section: 'People', short: 'Leave' },
    { to: '/admin/classes', label: 'Classes & Subjects', icon: LuSchool, section: 'Academics', short: 'Classes' },
    { to: '/admin/attendance', label: 'Attendance', icon: LuCalendarCheck, section: 'Academics' },
    { to: '/admin/exams', label: 'Examinations', icon: LuAward, section: 'Academics', short: 'Exams' },
    { to: '/admin/marks', label: 'Marks Entry', icon: LuClipboardCheck, section: 'Academics', short: 'Marks' },
    { to: '/admin/homework', label: 'Homework', icon: LuNotebookPen, section: 'Academics' },
    { to: '/admin/materials', label: 'Study Materials', icon: LuFileText, section: 'Academics', short: 'Materials' },
    { to: '/admin/timetable', label: 'Timetable', icon: LuCalendarDays, section: 'Academics' },
    { to: '/admin/certificates', label: 'ID Cards & Certificates', icon: LuIdCard, section: 'Academics', short: 'ID Cards' },
    { to: '/admin/promotion', label: 'New Session & Promotion', icon: LuArrowUpRight, section: 'Academics', short: 'Promotion' },
    { to: '/admin/fees', label: 'Fees', icon: LuWallet, section: 'Finance & Reports', tab: true },
    { to: '/admin/reports', label: 'Reports & Export', icon: LuFileSpreadsheet, section: 'Finance & Reports', short: 'Reports' },
    { to: '/admin/announcements', label: 'Announcements', icon: LuMegaphone, section: 'Communication', tab: true, short: 'Notices' },
    { to: '/admin/complaints', label: 'Complaints & Suggestions', icon: LuMessageSquareWarning, section: 'Communication', short: 'Complaints' },
    { to: '/admin/messages', label: 'Messages', icon: LuMail, section: 'Communication' },
    { to: '/admin/gallery', label: 'Gallery', icon: LuImage, section: 'Communication' },
    { to: '/admin/calendar', label: 'Calendar', icon: LuCalendarRange, section: 'Planner' },
    { to: '/admin/todos', label: 'To-do List', icon: LuListTodo, section: 'Planner', short: 'To-do' },
    { to: '/admin/automation', label: 'Automation', icon: LuZap, section: 'System' },
    { to: '/admin/backup', label: 'Backup & Email', icon: LuDatabaseBackup, section: 'System', short: 'Backup' },
    { to: '/admin/activity', label: 'Activity Log', icon: LuActivity, section: 'System', short: 'Activity' },
    { to: '/admin/settings', label: 'Settings', icon: LuSettings, section: 'System' },
  ],
  teacher: [
    { to: '/teacher', label: 'Dashboard', icon: LuLayoutDashboard, tab: true, short: 'Home' },
    { to: '/teacher/classes', label: 'My Classes', icon: LuUsers, section: 'Teaching', tab: true, short: 'Classes' },
    { to: '/teacher/attendance', label: 'Attendance', icon: LuCalendarCheck, section: 'Teaching', tab: true },
    { to: '/teacher/homework', label: 'Homework', icon: LuNotebookPen, section: 'Teaching', tab: true },
    { to: '/teacher/marks', label: 'Marks Entry', icon: LuClipboardCheck, section: 'Teaching', short: 'Marks' },
    { to: '/teacher/results', label: 'Results', icon: LuAward, section: 'Teaching' },
    { to: '/teacher/materials', label: 'Study Materials', icon: LuFileText, section: 'Teaching', short: 'Materials' },
    { to: '/teacher/leave', label: 'Leave Requests', icon: LuCalendarOff, section: 'Teaching', short: 'Leave' },
    { to: '/teacher/timetable', label: 'Timetable', icon: LuCalendarDays, section: 'Schedule' },
    { to: '/teacher/notices', label: 'Notices', icon: LuMegaphone, section: 'Schedule' },
    { to: '/teacher/calendar', label: 'Calendar', icon: LuCalendarRange, section: 'Planner' },
    { to: '/teacher/todos', label: 'To-do List', icon: LuListTodo, section: 'Planner', short: 'To-do' },
    { to: '/teacher/my-attendance', label: 'My Attendance', icon: LuUserCheck, section: 'Account', short: 'My Attend.' },
    { to: '/teacher/complaints', label: 'Complaints & Suggestions', icon: LuMessageSquareWarning, section: 'Account', short: 'Complaints' },
    { to: '/teacher/profile', label: 'Profile', icon: LuUser, section: 'Account' },
  ],
  student: [
    { to: '/student', label: 'Dashboard', icon: LuLayoutDashboard, tab: true, short: 'Home' },
    { to: '/student/attendance', label: 'Attendance', icon: LuCalendarCheck, section: 'Learning' },
    { to: '/student/results', label: 'Results', icon: LuAward, section: 'Learning', tab: true },
    { to: '/student/homework', label: 'Homework', icon: LuNotebookPen, section: 'Learning', tab: true },
    { to: '/student/materials', label: 'Study Materials', icon: LuBookOpen, section: 'Learning', short: 'Materials' },
    { to: '/student/timetable', label: 'Timetable', icon: LuCalendarDays, section: 'Learning' },
    { to: '/student/leave', label: 'Leave', icon: LuCalendarOff, section: 'School' },
    { to: '/student/fees', label: 'Fees', icon: LuWallet, section: 'School', tab: true },
    { to: '/student/complaints', label: 'Complaints & Suggestions', icon: LuMessageSquareWarning, section: 'School', short: 'Complaints' },
    { to: '/student/notices', label: 'Notices', icon: LuMegaphone, section: 'School' },
    { to: '/student/calendar', label: 'Calendar', icon: LuCalendarRange, section: 'Planner' },
    { to: '/student/todos', label: 'To-do List', icon: LuListTodo, section: 'Planner', short: 'To-do' },
    { to: '/student/me', label: 'My Profile', icon: LuUser, section: 'Account', short: 'Profile' },
    { to: '/student/profile', label: 'Password', icon: LuSettings, section: 'Account' },
  ],
  parent: [
    { to: '/parent', label: 'Dashboard', icon: LuLayoutDashboard, tab: true, short: 'Home' },
    { to: '/parent/attendance', label: 'Attendance', icon: LuCalendarCheck, section: 'My Children', tab: true },
    { to: '/parent/results', label: 'Results', icon: LuAward, section: 'My Children', tab: true },
    { to: '/parent/homework', label: 'Homework', icon: LuNotebookPen, section: 'My Children' },
    { to: '/parent/fees', label: 'Fees', icon: LuWallet, section: 'My Children', tab: true },
    { to: '/parent/leave', label: 'Leave Applications', icon: LuCalendarOff, section: 'My Children', short: 'Leave' },
    { to: '/parent/feedback', label: 'Teacher Feedback', icon: LuMessageSquare, section: 'My Children', short: 'Feedback' },
    { to: '/parent/complaints', label: 'Complaints & Suggestions', icon: LuMessageSquareWarning, section: 'School', short: 'Complaints' },
    { to: '/parent/notices', label: 'Notices', icon: LuMegaphone, section: 'School' },
    { to: '/parent/calendar', label: 'Calendar', icon: LuCalendarRange, section: 'Planner' },
    { to: '/parent/todos', label: 'To-do List', icon: LuListTodo, section: 'Planner', short: 'To-do' },
    { to: '/parent/profile', label: 'Profile', icon: LuUser, section: 'Account' },
  ],
};

const ROUTES: Record<User['role'], Routes> = {
  admin: [
    ['/admin', () => <AdminHome />],
    ['/admin/calendar', () => <CalendarPage />],
    ['/admin/staff-attendance', () => <StaffAttendancePage />],
    ['/admin/leave', () => <LeavePage />],
    ['/admin/certificates', () => <CertificatesPage />],
    ['/admin/promotion', () => <PromotionPage />],
    ['/admin/complaints', () => <ComplaintsPage />],
    ['/admin/todos', () => <TodoPage />],
    ['/admin/students', () => <StudentsPage />],
    ['/admin/students/:id', (p) => <StudentDetail id={Number(p.id)} back="/admin/students" />],
    ['/admin/teachers', () => <TeachersPage />],
    ['/admin/parents', () => <ParentsPage />],
    ['/admin/admissions', () => <AdmissionsAdminPage />],
    ['/admin/classes', () => <ClassesAdminPage />],
    ['/admin/attendance', () => <AttendanceManager />],
    ['/admin/exams', () => <ExamsAdminPage />],
    ['/admin/marks', () => <MarksEntry />],
    ['/admin/homework', () => <HomeworkManager />],
    ['/admin/materials', () => <MaterialsManager />],
    ['/admin/timetable', () => <TimetableAdminPage />],
    ['/admin/fees', () => <FeesAdminPage />],
    ['/admin/reports', () => <ReportsPage />],
    ['/admin/announcements', () => <AnnouncementsAdminPage />],
    ['/admin/messages', () => <MessagesPage />],
    ['/admin/gallery', () => <GalleryAdminPage />],
    ['/admin/automation', () => <AutomationPage />],
    ['/admin/backup', () => <BackupPage />],
    ['/admin/activity', () => <ActivityPage />],
    ['/admin/settings', () => <SettingsPage />],
    ['/admin/notices', () => <NoticesFeed />],
    ['/admin/profile', () => <ProfilePage />],
  ],
  teacher: [
    ['/teacher', () => <TeacherHome />],
    ['/teacher/calendar', () => <CalendarPage />],
    ['/teacher/leave', () => <LeavePage />],
    ['/teacher/my-attendance', () => <MyStaffAttendancePage />],
    ['/teacher/complaints', () => <ComplaintsPage />],
    ['/teacher/todos', () => <TodoPage />],
    ['/teacher/classes', () => <ClassRoster />],
    ['/teacher/students/:id', (p) => <StudentDetail id={Number(p.id)} back="/teacher/classes" />],
    ['/teacher/attendance', () => <AttendanceManager />],
    ['/teacher/homework', () => <HomeworkManager />],
    ['/teacher/marks', () => <MarksEntry />],
    ['/teacher/results', () => <ResultSheets />],
    ['/teacher/materials', () => <MaterialsManager />],
    ['/teacher/timetable', () => <MyTimetablePage show="class" />],
    ['/teacher/notices', () => <NoticesFeed />],
    ['/teacher/profile', () => <ProfilePage />],
  ],
  student: [
    ['/student', () => <StudentHome />],
    ['/student/calendar', () => <CalendarPage />],
    ['/student/leave', () => <LeavePage />],
    ['/student/complaints', () => <ComplaintsPage />],
    ['/student/todos', () => <TodoPage />],
    ['/student/attendance', () => <StudentDataPage kind="attendance" />],
    ['/student/results', () => <StudentDataPage kind="results" />],
    ['/student/homework', () => <StudentDataPage kind="homework" />],
    ['/student/materials', () => <StudentDataPage kind="materials" />],
    ['/student/fees', () => <StudentDataPage kind="fees" />],
    ['/student/timetable', () => <MyTimetablePage show="teacher" />],
    ['/student/notices', () => <NoticesFeed />],
    ['/student/me', () => <StudentProfilePage />],
    ['/student/profile', () => <ProfilePage />],
    ['/student/password', () => <ProfilePage />],
  ],
  parent: [
    ['/parent', () => <ParentHome />],
    ['/parent/calendar', () => <CalendarPage />],
    ['/parent/leave', () => <LeavePage />],
    ['/parent/complaints', () => <ComplaintsPage />],
    ['/parent/todos', () => <TodoPage />],
    ['/parent/attendance', () => <ParentDataPage kind="attendance" />],
    ['/parent/results', () => <ParentDataPage kind="results" />],
    ['/parent/homework', () => <ParentDataPage kind="homework" />],
    ['/parent/fees', () => <ParentDataPage kind="fees" />],
    ['/parent/feedback', () => <ParentDataPage kind="feedback" />],
    ['/parent/notices', () => <NoticesFeed />],
    ['/parent/profile', () => <ProfilePage />],
  ],
};

export function DashboardApp({ user }: { user: User }) {
  const { path } = useLocation();
  const nav = NAV[user.role];
  let content: ReactNode = null;
  for (const [pattern, render] of ROUTES[user.role]) {
    const params = matchPath(pattern, path);
    if (params) { content = render(params); break; }
  }
  const current = [...nav].sort((a, b) => b.to.length - a.to.length).find((n) => path === n.to || path.startsWith(n.to + '/'));
  return (
    <DashboardLayout user={user} nav={nav} title={current?.label ?? 'Dashboard'}>
      {content ?? <Card><EmptyState title="Page not found" message="This page does not exist in your portal." /></Card>}
    </DashboardLayout>
  );
}
