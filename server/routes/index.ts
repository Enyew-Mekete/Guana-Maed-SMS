import {Router} from 'express';
import {adminRouter} from './admin.routes.ts';
import {authRouter} from './auth.routes.ts';
import {catalogRouter} from './catalog.routes.ts';
import {inventoryRouter} from './inventory.routes.ts';
import {recipesRouter} from './recipes.routes.ts';
import {requisitionsRouter} from './requisitions.routes.ts';
import {rolesUsersRouter} from './rolesUsers.routes.ts';
import {systemRouter} from './system.routes.ts';
import {transactionsRouter} from './transactions.routes.ts';

export const apiRouter = Router();

apiRouter.use('/auth', authRouter);
apiRouter.use('/', systemRouter);
apiRouter.use('/', rolesUsersRouter);
apiRouter.use('/', catalogRouter);
apiRouter.use('/', inventoryRouter);
apiRouter.use('/', requisitionsRouter);
apiRouter.use('/', recipesRouter);
apiRouter.use('/', transactionsRouter);
apiRouter.use('/', adminRouter);
