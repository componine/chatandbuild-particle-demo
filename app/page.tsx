import ParticleField from '@/components/ParticleField';

export default function Home() {
  return (
    <main className="bg-white">
      <section className="bg-white h-screen" />

      <section className="relative bg-white h-screen">
        <ParticleField />
      </section>

      <section className="bg-white h-screen" />
    </main>
  );
}
