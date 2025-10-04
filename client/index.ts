export * from './Client';
export * from './CertFiles';
export * from './Certificate';

export * from './Main';
import Main from './Main';

if (module === require.main)
    Main.run().catch(console.error);