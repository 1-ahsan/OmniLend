
import LoginForm from "../components/LoginPage.jsx";

export default function LoginPage() {
    return (
        <div className="flex min-h-screen items-center justify-center bg-[#f7f9fc] px-5">

            <div className="w-full max-w-md">

                <div className="mb-8 text-center">
                    <div className="mb-4 inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-teal-700 text-2xl font-bold text-white">
                        O
                    </div>

                    <h1 className="text-3xl font-bold text-[#172b3a]">
                        OmniLend
                    </h1>

                    <p className="mt-2 text-sm text-gray-500">
                        Platform Administration Portal
                    </p>
                </div>

                <div className="rounded-2xl border border-gray-100 bg-white p-8 shadow-sm">

                    <h2 className="text-xl font-semibold text-[#172b3a]">
                        Welcome back
                    </h2>

                    <p className="mb-7 mt-2 text-sm text-gray-500">
                        Sign in to manage the OmniLend platform.
                    </p>

                    <LoginForm />

                </div>

                <p className="mt-6 text-center text-xs text-gray-400">
                    OmniLend Platform Administration
                </p>

            </div>
        </div>
    );
}
