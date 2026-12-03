"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { AegisBrand } from "~/app/_components/aegis-brand";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "~/components/ui/tabs";
import { authClient } from "~/clients/auth/react";
import { showErrorToast } from "~/components/core/toast-notifications";
import { ThemeToggle } from "~/components/core/theme-toggle";

interface LoginPageProps {
  firstTime?: boolean;
  inviteOnlySignup?: boolean;
}

export function LoginPage({
  firstTime = false,
  inviteOnlySignup = false,
}: LoginPageProps) {
  const router = useRouter();
  const [pending, setPending] = useState(false);

  const [loginUsername, setLoginUsername] = useState("");
  const [loginPassword, setLoginPassword] = useState("");

  const [regEmail, setRegEmail] = useState("");
  const [regUsername, setRegUsername] = useState("");
  const [regPassword, setRegPassword] = useState("");
  const [regName, setRegName] = useState("");
  const [regInviteCode, setRegInviteCode] = useState("");

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setPending(true);
    try {
      const result = await authClient.signIn.username({
        username: loginUsername,
        password: loginPassword,
      });
      if (result.error) {
        showErrorToast(result.error.message ?? "Failed to sign in");
        return;
      }
      router.push("/dashboard");
    } finally {
      setPending(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setPending(true);
    try {
      const signUpInput: Parameters<typeof authClient.signUp.email>[0] & {
        inviteCode?: string;
      } = {
        email: regEmail,
        password: regPassword,
        username: regUsername,
        name: regName,
      };

      if (inviteOnlySignup) {
        signUpInput.inviteCode = regInviteCode;
      }

      const result = await authClient.signUp.email(signUpInput);
      if (result.error) {
        showErrorToast(result.error.message ?? "Failed to create account");
        return;
      }
      router.push("/dashboard");
    } finally {
      setPending(false);
    }
  };

  return (
    <div className="bg-background relative flex min-h-screen flex-col items-center justify-center overflow-hidden px-4 py-16">
      <div className="aegis-grid pointer-events-none absolute inset-0 opacity-25" aria-hidden="true" />
      <div className="pointer-events-none absolute inset-x-0 top-0 h-px w-24 bg-signal" aria-hidden="true" />

      <div className="absolute right-4 top-4 z-10">
        <ThemeToggle className="size-9 rounded-none border border-line text-muted-foreground hover:border-line-strong hover:text-foreground" />
      </div>

      <div className="relative w-full max-w-md">
        <div className="mb-8 flex flex-col items-center gap-4">
          <AegisBrand size="lg" logoLink="/" />
          <div className="font-mono text-[9px] tracking-[0.2em] text-faint">
            SECURE ACCESS // GUARDIAN GATE
          </div>
        </div>

        <div className="aegis-clip relative border border-line bg-panel shadow-[0_24px_80px_rgba(0,0,0,0.35)]">
          <div className="absolute left-0 top-0 h-0.5 w-20 bg-signal" aria-hidden="true" />
          <Tabs defaultValue={firstTime ? "register" : "login"}>
            <TabsList className="grid h-11 w-full grid-cols-2 rounded-none border-b border-line bg-panel-raised p-0">
              <TabsTrigger
                value="login"
                className="rounded-none font-mono text-[10px] tracking-[0.16em] data-[state=active]:bg-signal/10 data-[state=active]:text-signal data-[state=active]:shadow-none"
              >
                AUTHENTICATE
              </TabsTrigger>
              <TabsTrigger
                value="register"
                className="rounded-none font-mono text-[10px] tracking-[0.16em] data-[state=active]:bg-signal/10 data-[state=active]:text-signal data-[state=active]:shadow-none"
              >
                ENROLL
              </TabsTrigger>
            </TabsList>

            <TabsContent value="login" className="mt-0 p-6">
              <form className="space-y-5" onSubmit={handleLogin}>
                <div className="space-y-2">
                  <Label htmlFor="login-username" className="font-mono text-[10px] tracking-[0.16em] text-muted-foreground">
                    USERNAME
                  </Label>
                  <Input
                    id="login-username"
                    type="text"
                    autoComplete="username"
                    required
                    value={loginUsername}
                    onChange={(e) => setLoginUsername(e.target.value)}
                    className="rounded-none border-line bg-background font-mono text-sm focus-visible:ring-signal/40"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="login-password" className="font-mono text-[10px] tracking-[0.16em] text-muted-foreground">
                    PASSWORD
                  </Label>
                  <Input
                    id="login-password"
                    type="password"
                    autoComplete="current-password"
                    required
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    className="rounded-none border-line bg-background font-mono text-sm focus-visible:ring-signal/40"
                  />
                </div>
                <Button
                  type="submit"
                  className="aegis-clip-sm h-11 w-full bg-signal font-mono text-[11px] font-bold tracking-[0.16em] text-primary-foreground hover:bg-signal-hover"
                  disabled={pending}
                >
                  {pending ? "VERIFYING..." : "SIGN IN"}
                </Button>
              </form>
            </TabsContent>

            <TabsContent value="register" className="mt-0 p-6">
              <form className="space-y-5" onSubmit={handleRegister}>
                <div className="space-y-2">
                  <Label htmlFor="reg-name" className="font-mono text-[10px] tracking-[0.16em] text-muted-foreground">
                    NAME
                  </Label>
                  <Input
                    id="reg-name"
                    type="text"
                    autoComplete="name"
                    required
                    value={regName}
                    onChange={(e) => setRegName(e.target.value)}
                    className="rounded-none border-line bg-background font-mono text-sm focus-visible:ring-signal/40"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="reg-email" className="font-mono text-[10px] tracking-[0.16em] text-muted-foreground">
                    EMAIL
                  </Label>
                  <Input
                    id="reg-email"
                    type="email"
                    autoComplete="email"
                    required
                    value={regEmail}
                    onChange={(e) => setRegEmail(e.target.value)}
                    className="rounded-none border-line bg-background font-mono text-sm focus-visible:ring-signal/40"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="reg-username" className="font-mono text-[10px] tracking-[0.16em] text-muted-foreground">
                    USERNAME
                  </Label>
                  <Input
                    id="reg-username"
                    type="text"
                    autoComplete="username"
                    required
                    minLength={3}
                    maxLength={30}
                    value={regUsername}
                    onChange={(e) => setRegUsername(e.target.value)}
                    className="rounded-none border-line bg-background font-mono text-sm focus-visible:ring-signal/40"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="reg-password" className="font-mono text-[10px] tracking-[0.16em] text-muted-foreground">
                    PASSWORD
                  </Label>
                  <Input
                    id="reg-password"
                    type="password"
                    autoComplete="new-password"
                    required
                    minLength={8}
                    value={regPassword}
                    onChange={(e) => setRegPassword(e.target.value)}
                    className="rounded-none border-line bg-background font-mono text-sm focus-visible:ring-signal/40"
                  />
                </div>
                {inviteOnlySignup && (
                  <div className="space-y-2">
                    <Label htmlFor="reg-invite-code" className="font-mono text-[10px] tracking-[0.16em] text-muted-foreground">
                      INVITE CODE
                    </Label>
                    <Input
                      id="reg-invite-code"
                      type="text"
                      autoComplete="off"
                      required
                      value={regInviteCode}
                      onChange={(e) => setRegInviteCode(e.target.value)}
                      className="rounded-none border-line bg-background font-mono text-sm focus-visible:ring-signal/40"
                    />
                  </div>
                )}
                <Button
                  type="submit"
                  className="aegis-clip-sm h-11 w-full bg-signal font-mono text-[11px] font-bold tracking-[0.16em] text-primary-foreground hover:bg-signal-hover"
                  disabled={pending}
                >
                  {pending ? "PROVISIONING..." : "CREATE IDENTITY"}
                </Button>
              </form>
            </TabsContent>
          </Tabs>
        </div>

        <div className="mt-5 flex items-center justify-between font-mono text-[9px] tracking-[0.16em] text-faint">
          <span>GUARDIAN GATED ACCESS</span>
          <Link href="/" className="transition-colors hover:text-signal">
            RETURN TO BASE
          </Link>
        </div>
      </div>
    </div>
  );
}
