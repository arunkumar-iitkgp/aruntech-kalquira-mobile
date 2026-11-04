import 'dotenv/config';
import { app } from './app.mjs';

const port = Number(process.env.PORT ?? 4000);

app.listen(port, () => {
  console.log(`kalquira payment server listening on http://localhost:${port}`);
  console.log(`Health check: http://localhost:${port}/health`);
});
