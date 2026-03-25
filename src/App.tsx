import { Navigate, Route, Routes } from 'react-router-dom'
import { Onboarding } from './pages/Onboarding'
import { Pet } from './pages/Pet'

export default function App() {
  return (
    <Routes>
      <Route path="/onboarding" element={<Onboarding />} />
      <Route path="/pet" element={<Pet />} />
      <Route path="*" element={<Navigate to="/onboarding" replace />} />
    </Routes>
  )
}
