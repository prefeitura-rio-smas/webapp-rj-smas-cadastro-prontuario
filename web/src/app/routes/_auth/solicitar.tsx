import { createFileRoute, redirect } from '@tanstack/react-router';

export const Route = createFileRoute('/_auth/solicitar')({
  beforeLoad: () => {
    throw redirect({ to: '/cadastro', replace: true });
  },
});
