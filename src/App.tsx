import { Routes, Route } from 'react-router-dom'
import Layout from './components/Layout'
import Dashboard from './pages/Dashboard'
import StructurePage from './pages/StructurePage'
import ArchitecturePage from './pages/ArchitecturePage'
import FeaturesPage from './pages/FeaturesPage'
import CodeQualityPage from './pages/CodeQualityPage'
import SynthesisPage from './pages/SynthesisPage'
import LifecyclePage from './pages/LifecyclePage'

export default function App() {
  return (
    <Layout>
      <Routes>
        <Route path="/" element={<Dashboard />} />
        <Route path="/structure" element={<StructurePage />} />
        <Route path="/architecture" element={<ArchitecturePage />} />
        <Route path="/features" element={<FeaturesPage />} />
        <Route path="/code-quality" element={<CodeQualityPage />} />
        <Route path="/synthesis" element={<SynthesisPage />} />
        <Route path="/lifecycle" element={<LifecyclePage />} />
      </Routes>
    </Layout>
  )
}
