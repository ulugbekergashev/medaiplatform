/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState } from 'react';
import { Toaster } from './components/ui/sonner';
import Sidebar from './components/Sidebar';
import Header from './components/Header';
import Dashboard from './components/Dashboard';
import LearningModule from './components/LearningModule';
import VirtualPatientModule from './components/VirtualPatientModule';
import AcademicPanel from './components/AcademicPanel';
import CohortView from './components/CohortView';
import KnowledgeMap from './components/KnowledgeMap';
import Analytics from './components/Analytics';
import ProfessorPanel from './components/ProfessorPanel';
import Library from './components/Library';
import CoursesListPage from './components/CoursesListPage';
import CourseView from './components/CourseView';
import LessonView from './components/LessonView';

export type Page = 'dashboard' | 'learn' | 'vp' | 'library' | 'kg' | 'analytics' | 'cohort' | 'alerts' | 'pulse' | 'professor' | 'courses' | 'course' | 'lesson';
export type Role = 'student' | 'instructor';

export default function App() {
  const [currentPage, setCurrentPage] = useState<Page>('courses');
  const [role, setRole] = useState<Role>('student');
  const [learningTopic, setLearningTopic] = useState<string>('');
  const [activeCourseId, setActiveCourseId] = useState<number | null>(null);
  const [activeLessonId, setActiveLessonId] = useState<number | null>(null);

  const navigateTo = (page: string, topic?: string, courseId?: number, lessonId?: number) => {
    setCurrentPage(page as Page);
    if (topic) setLearningTopic(topic);
    else setLearningTopic('');
    if (courseId !== undefined) setActiveCourseId(courseId);
    if (lessonId !== undefined) setActiveLessonId(lessonId);
  };

  const handleToggleRole = () => {
    const next = role === 'student' ? 'instructor' : 'student';
    setRole(next);
    if (next === 'instructor') {
      setCurrentPage('professor');
    } else {
      setCurrentPage('courses');
    }
  };

  const renderPage = () => {
    switch (currentPage) {
      case 'dashboard':
        return <Dashboard onNavigate={navigateTo} />;
      case 'learn':
        return <LearningModule initialTopic={learningTopic} />;
      case 'vp':
        return <VirtualPatientModule onNavigate={navigateTo} />;
      case 'library':
        return <Library />;
      case 'kg':
        return <KnowledgeMap onNavigate={navigateTo} />;
      case 'analytics':
        return <Analytics />;
      case 'cohort':
      case 'alerts':
      case 'pulse':
        if (role === 'student' && currentPage === 'cohort') {
          return <CohortView onNavigate={navigateTo} />;
        }
        return <AcademicPanel initialTab={currentPage} />;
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
            onSelectCourse={(id) => navigateTo('course', undefined, id)}
            onGoToProfessor={() => {
              setRole('instructor');
              setCurrentPage('professor');
            }}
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
        role={role}
        onToggleRole={handleToggleRole}
      />
      <div className="flex-1 flex flex-col min-w-0">
        <Header />
        <main className="flex-1 overflow-y-auto p-6 md:p-8">
          {renderPage()}
        </main>
      </div>
      <Toaster position="bottom-right" theme="dark" />
    </div>
  );
}
