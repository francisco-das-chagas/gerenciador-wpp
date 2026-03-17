/** @type {import('next').NextConfig} */
const nextConfig = {
  // Habilita React strict mode para detectar problemas cedo
  reactStrictMode: true,

  // Transpila pacotes do monorepo
  transpilePackages: ['@wm/shared'],

  // Desabilita type checking no build (já validado via tsc localmente)
  typescript: {
    ignoreBuildErrors: true,
  },

  // Desabilita lint no build (já executado via lint script)
  eslint: {
    ignoreDuringBuilds: true,
  },
};

module.exports = nextConfig;
