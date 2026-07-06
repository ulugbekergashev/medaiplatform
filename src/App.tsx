/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useEffect, useRef } from 'react';
import { Toaster } from './components/ui/sonner';
import Sidebar from './components/Sidebar';
import Header from './components/Header';
import Dashboard from './components/Dashboard';
import LearningModule from './components/LearningModule';
import VirtualPatientModule from './components/VirtualPatientModule';
import TeacherAnalytics from './components/TeacherAnalytics';
import TeacherAnnouncements from './components/TeacherAnnouncements';
import ReviewPage from './components/ReviewPage';
import CohortView from './components/CohortView';
import Analytics from './components/Analytics';
import ProfessorPanel from './components/ProfessorPanel';
import CoursesListPage from './components/CoursesListPage';
import CourseView from './components/CourseView';
import LessonView from './components/LessonView';
import AuthPage from './components/AuthPage';
import { useAuth } from './hooks/useAuth';
import { GraduationCap } from 'lucide-react';

export type Page =
  | 'dashboard' | 'learn' | 'vp' | 'analytics' | 'cohort' | 'review'
  | 'professor' | 'teacher-analytics' | 'announcements' | 'courses' | 'course' | 'lesson';
export type Role = 'student' | 'instructor';

export default function App() {
  const { user, loading, logout } = useAuth();

  const [currentPage, setCurrentPage] = useState<Page>('courses');
  const [role, setRole] = useState<Role>('student');
  const [learningTopic, setLearningTopic] = useState<string>('');
  const [activeCourseId, setActiveCourseId] = useState<string | null>(null);
  const [activeLessonId, setActiveLessonId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  // Derive initial page/role from authenticated user role
  const effectiveRole: Role = (user?.role === 'teacher' || user?.role === 'admin')
    ? 'instructor'
    : role;

  // Boot: bir martalik boshlang'ich sahifa (auth-refresh sahifani uloqtirmasligi
  // uchun ref guard — onAuthStateChange har refresh'da user'ni qayta set qiladi)
  const bootedRef = useRef(false);
  useEffect(() => {
    if (!user || bootedRef.current) return;
    bootedRef.current = true;
    setCurrentPage(user.role === 'teacher' || user.role === 'admin' ? 'professor' : 'dashboard');
  }, [user]);

  const navigateTo = (page: string, topic?: string, courseId?: string, lessonId?: string) => {
    setCurrentPage(page as Page);
    if (topic) setLearningTopic(topic);
    else setLearningTopic('');
    if (courseId !== undefined) setActiveCourseId(courseId);
    if (lessonId !== undefined) setActiveLessonId(lessonId);
  };

  const handleToggleRole = () => {
    const next = effectiveRole === 'student' ? 'instructor' : 'student';
    setRole(next);
    if (next === 'instructor') {
      setCurrentPage('professor');
    } else {
      setCurrentPage('courses');
    }
  };

  // Loading screen
  if (loading) {
    return (
      <div className="min-h-screen bg-bg-primary flex items-center justify-center">
        <div className="flex flex-col items-center gap-4">
          <div className="w-12 h-12 bg-med-blue rounded-2xl flex items-center justify-center">
            <GraduationCap className="w-6 h-6 text-white" />
          </div>
          <div className="w-6 h-6 border-2 border-med-blue border-t-transparent rounded-full animate-spin" />
        </div>
      </div>
    );
  }

  // Auth gate
  if (!user) {
    return (
      <>
        <AuthPage />
        <Toaster position="bottom-right" theme="dark" />
      </>
    );
  }

  const renderPage = () => {
    switch (currentPage) {
      case 'dashboard':
        return <Dashboard onNavigate={navigateTo} />;
      case 'learn':
        return <LearningModule initialTopic={learningTopic} />;
      case 'vp':
        return <VirtualPatientModule onNavigate={navigateTo} />;
      case 'analytics':
        return <Analytics />;
      case 'cohort':
        return <CohortView onNavigate={navigateTo} />;
      case 'review':
        return <ReviewPage onNavigate={navigateTo} />;
      case 'teacher-analytics':
        return <TeacherAnalytics />;
      case 'announcements':
        return <TeacherAnnouncements />;
      case 'professor':
        return (
          <ProfessorPanel
            onBack={() => {
              setRole('student');
              setCurrentPage('dashboard');
            }}
          />
        );
      case 'courses':
        return (
          <CoursesListPage
            searchQuery={searchQuery}
            onSelectCourse={(id) => navigateTo('course', undefined, id)}
            onGoToProfessor={
              effectiveRole === 'instructor'
                ? () => {
                    setRole('instructor');
                    setCurrentPage('professor');
                  }
                : undefined
            }
          />
        );
      case 'course':
        return activeCourseId ? (
          <CourseView
            courseId={activeCourseId}
            onBack={() => setCurrentPage('courses')}
            onSelectLesson={(lessonId) => navigateTo('lesson', undefined, activeCourseId, lessonId)}
          />
        ) : (
          <CoursesListPage
            onSelectCourse={(id) => navigateTo('course', undefined, id)}
          />
        );
      case 'lesson':
        return activeLessonId && activeCourseId ? (
          <LessonView
            lessonId={activeLessonId}
            courseId={activeCourseId}
            onBack={() => navigateTo('course', undefined, activeCourseId)}
          />
        ) : (
          <CoursesListPage
            onSelectCourse={(id) => navigateTo('course', undefined, id)}
          />
        );
      default:
        return (
          <div className="flex items-center justify-center h-full text-text-2">
            Bu sahifa hali tayyor emas.
          </div>
        );
    }
  };

  return (
    <div className="flex h-screen bg-bg-primary text-text-1 overflow-hidden">
      <Sidebar
        currentPage={currentPage}
        onNavigate={navigateTo}
        role={effectiveRole}
        onToggleRole={handleToggleRole}
        user={user}
        onLogout={logout}
        mobileOpen={mobileNavOpen}
        onCloseMobile={() => setMobileNavOpen(false)}
      />
      <div className="flex-1 flex flex-col min-w-0">
        <Header
          user={user}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          onMenuClick={() => setMobileNavOpen(true)}
        />
        <main className="flex-1 overflow-y-auto p-4 md:p-6 lg:p-8">
          {renderPage()}
        </main>
      </div>
      <Toaster position="bottom-right" theme="dark" />
    </div>
  );
}
