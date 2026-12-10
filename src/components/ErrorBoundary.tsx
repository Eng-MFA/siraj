import { Component, type ErrorInfo, type ReactNode } from 'react'
import { AlertTriangle, RotateCcw } from 'lucide-react'

interface Props {
  children: ReactNode
}

interface State {
  hasError: boolean
  message: string
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: '' }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || 'حدث خطأ غير متوقع في التطبيق',
    }
  }

  componentDidCatch(_error: Error, _info: ErrorInfo) {
    // Error captured cleanly by boundary UI
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen islamic-watermark flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white rounded-2xl border border-amber-200 shadow-sm p-6 text-center space-y-4">
            <div className="w-14 h-14 mx-auto rounded-full bg-amber-50 text-amber-700 flex items-center justify-center">
              <AlertTriangle className="w-7 h-7" />
            </div>
            <h2 className="text-xl font-bold text-[#1E293B]">عذراً، حدث عطل طارئ</h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[44px] rounded-xl bg-[#0F5132] text-white font-semibold hover:bg-[#145A32] transition-colors"
            >
              <RotateCcw className="w-4 h-4" />
              إعادة تحميل المنصة
            </button>
          </div>
        </div>
      )
    }

    return this.props.children
  }
}
