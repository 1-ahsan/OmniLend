
import {
    Bell,
    UserCircle,
} from "lucide-react";

export default function AdminTopbar() {
    return (
        <header className="flex h-20 shrink-0 items-center justify-between border-b border-slate-200 bg-white px-8">

            {/* Page information */}
            <div>
                <h2 className="text-lg font-semibold text-slate-800">
                    Platform Overview
                </h2>

                <p className="text-sm text-slate-500">
                    Welcome to OmniLend administration
                </p>
            </div>

            {/* Right side */}
            <div className="flex items-center gap-6">

                {/* Notifications */}
                <button className="relative rounded-full p-2 text-slate-500 hover:bg-slate-100">
                    <Bell size={21} />

                    <span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-red-500" />
                </button>

                {/* Admin profile */}
                <div className="flex items-center gap-3">

                    <UserCircle size={34} className="text-slate-500" />

                    <div>
                        <p className="text-sm font-semibold text-slate-800">
                            Super Admin
                        </p>

                        <p className="text-xs text-slate-500">
                            Platform Administrator
                        </p>
                    </div>

                </div>

            </div>

        </header>
    );
}
