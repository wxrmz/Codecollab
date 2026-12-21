"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import api, { errMsg } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { User } from "@/types";
import { AuthLink, AuthShell, Field } from "@/components/ui/AuthShell";

export default function LoginPage() {
  const { login } = useAuth();
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const res = await api.post<{ user: User }>(`/api/auth/login`, { username, password });
      login(res.data.user);
      router.push("/");
    } catch (err: unknown) {
      setError(errMsg(err, "Something went wrong"));
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell title="Welcome back" subtitle="Sign in to continue reviewing with your team" error={error}
      footer={<>New to CodeCollab? <AuthLink href="/register">Create an account</AuthLink></>}>
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <Field id="username" label="Username" type="text" value={username} onChange={(e) => setUsername(e.target.value)}
          autoComplete="username" required autoFocus />
        <Field id="password" label="Password" type="password" value={password} onChange={(e) => setPassword(e.target.value)}
          autoComplete="current-password" required />
        <button type="submit" disabled={loading} className="btn-primary w-full !h-[52px] !text-[17px] mt-2">
          {loading ? <><span className="spinner !border-black/20 !border-t-black" /> Signing in…</> : "Sign in"}
        </button>
      </form>
    </AuthShell>
  );
}
