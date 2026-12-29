import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AnalysisProvider } from '@/features/analysis/AnalysisContext'
import { HomePage } from './HomePage'
import { WorkspacePage } from './WorkspacePage'

export default function App() {
  // Map filters live in the URL, so navigation must update their checkboxes at once.
  return <BrowserRouter useTransitions={false}><AnalysisProvider>
    <Routes>
      <Route path="/" element={<HomePage />} />
      <Route path="/explore" element={<WorkspacePage />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  </AnalysisProvider></BrowserRouter>
}
