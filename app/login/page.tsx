import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import {
  AUTH_COOKIE_NAME,
  createSessionToken,
  getExpectedPassword,
} from "@/lib/auth";

export const dynamic = "force-dynamic";

async function loginAction(formData: FormData) {
  "use server";

  const password = String(formData.get("password") || "");
  if (password !== getExpectedPassword()) {
    redirect("/login?error=1");
  }

  const token = await createSessionToken();
  const cookieStore = await cookies();
  cookieStore.set(AUTH_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 14,
  });

  redirect("/");
}

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const params = await searchParams;
  const hasError = params.error === "1";

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-100/80 px-4 text-slate-900">
      <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="mb-6 flex flex-col items-center text-center">
          <img
            src="/leprens.png"
            alt="Logo Leprens"
            className="mb-3 h-14 w-auto max-w-[160px] rounded-xl border border-slate-200 bg-white px-3 py-1.5 object-contain"
          />
          <h1 className="text-lg font-bold text-slate-900">
            Leprens Climatización
          </h1>
          <p className="mt-1 text-xs text-slate-500">
            Acceso exclusivo para personal autorizado
          </p>
        </div>

        {hasError && (
          <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
            Contraseña incorrecta. Intenta de nuevo.
          </div>
        )}

        <form action={loginAction} className="space-y-4">
          <div>
            <label
              htmlFor="password"
              className="mb-1.5 block text-xs font-semibold text-slate-700"
            >
              Contraseña de acceso
            </label>
            <input
              id="password"
              type="password"
              name="password"
              required
              autoFocus
              placeholder="Ingresa la contraseña"
              className="w-full rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2.5 text-sm text-slate-900 transition focus:border-sky-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-sky-600/15"
            />
          </div>

          <button
            type="submit"
            className="w-full rounded-xl bg-sky-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-sky-700"
          >
            Entrar al panel
          </button>
        </form>
      </div>
    </div>
  );
}
