import ParticleField from '@/components/ParticleField';

export default function Home() {
  return (
    <main className="bg-white">
      <section className="bg-white h-dvh" />

      <section className="relative bg-white h-dvh">
        <ParticleField />
      </section>

      <section className="bg-white h-dvh" />
    </main>
  );
}
