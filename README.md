# Mafia — backend MVP

Node.js >=22, ES modules, Express + Socket.IO. No database or frontend. The server is the sole authority, and the room host is always a separate moderator, not a player.

## Windows / PowerShell

From the project root:

```powershell
npm.cmd ci
npm.cmd test
npm.cmd run test:network
npm.cmd start
```

`npm ci` installs the versions recorded in `package-lock.json`. `npm test` requires only Node.js; `test:network` needs npm packages. Open `http://127.0.0.1:3000/health` to check availability. To expose the server, run in another terminal:

```powershell
cloudflared tunnel --url http://127.0.0.1:3000
```

Room links use `https://<tunnel>/room/<roomId>`. Until a frontend is added, the room URL returns only JSON metadata. Put future frontend files in `public/`; the Socket.IO browser client is served by `/socket.io/socket.io.js`. The backend binds to loopback; tunnel URL changes on restart. The server does not persist rooms across restarts.

## Structure

```
src/
  domain/
    roles.js      # Team, RoleFlag, Ability, Role, role registry + night order
    player.js     # lobby identity and per-game player state
    rules.js      # configuration, role shuffle, plurality
    actions.js    # action validators, effect handlers, night resolution
    game.js       # event-driven phase state machine, night queue, votes
    room.js       # lobby, moderator, players, game lifecycle
    errors.js     # domain error codes
  application/
    mafia-server.js    # room registry, command whitelist, authorization, publisher
    session-manager.js # opaque session tokens, socket binding, reconnect
  protocol/
    commands.js        # exact input schemas
    projections.js     # role-specific state snapshots
  transport/
    http.js            # Express/static/health/room URL
    socket.js          # Socket.IO adapter, size/origin/rate checks
  server.js            # composition root
```

## Game state machine

`LOBBY → DAY → VOTING → VOTE_RESULTS → NIGHT → NIGHT_RESULTS → DAY → ...`.

The host starts, advances phases when `host.canAdvance` is true, or explicitly finishes the game. `game.reset` returns a finished game to lobby, keeping membership. At night, one living actor has a private prompt at a time. The order is Mafia kill vote (including Don), Detective and Two-Faced investigations, Doctor protection, Don investigation, Maniac kill, Lover alibi, Homeless visit, and Thief exchange on even nights. Actors in the same step act in membership order. The first prompt opens at the start of the night. A valid reply records the action and lets the host open the next prompt with `night.next`. Invalid replies leave the current prompt unchanged.

Each day starts with a 10-second turn for every living player in room order. The current speaker's tile is highlighted. After the last speaker, a 90-second group discussion begins. The host can start the vote at any time during the day, including after the timer expires. Day and night share a round number, and the next day starts a new round.

After the last night action, the host opens the night results and can then start the next day. A ballot closes after everyone votes or after 20 seconds, when the server records missing votes as abstentions. The host manually opens the final voting results and can then start the next night. If the elimination determines a winner, the game ends and displays the eliminated players on the final screen. Dead players stay connected as spectators.

The public chat opens during daytime discussion. All players can post, including eliminated players, and the host can read it. The Mafia chat stays open throughout the night for living Mafia and Don players, including between actions. Each channel retains its last 50 messages for the current game.

## Provisional house rules (change in domain/)

| Role | Team | Night action |
|---|---|---|
| Mafia | mafia | select kill target, excluding mafia/Don and self |
| Detective | civilian | learn if target belongs to mafia (Don counts, maniac does not) |
| Doctor | civilian | protect one target, including self, provided they did not protect that target the previous night |
| Don | mafia | vote for the mafia kill each night, even if no ordinary Mafia remain, and separately check whether a target is Detective |
| Maniac | solo | independent kill; can target anyone except self |
| Lover | civilian | act after the Maniac to protect another player and give them an alibi for the next daytime vote. The previous night's target is unavailable |
| Homeless (`homeless`) | civilian | visit a player and learn the names of their other visitors during the next day |
| Immortal (`immortal`) | civilian | survives all night deaths and can be eliminated by a daytime vote |
| Two-Faced (`twoFaced`) | civilian, then mafia | investigate one player each night and switch to the Mafia role when the next night begins after a positive check |
| Thief (`thief`) | civilian | on even nights, swap roles with a chosen player after night effects resolve if both survive |
| Civilian | civilian | none |

The Lover protects her target from both Mafia and Maniac attacks. If the Lover dies that night, her target dies with her, even if the target attacked her or was protected from direct attacks. A Doctor and Lover who choose each other both survive direct night attacks. If an alibi target receives the most votes, nobody is eliminated. The alibi expires after that vote.

Mafia and Don know teammate IDs, and the host knows everyone's role. For night actions, `targetId: null` skips the action. In voting it records an abstention. All Mafia kill votes, including Don's, count equally toward a unique plurality. A tie means no Mafia kill. Maniac kills are independent. Protection cancels all kills against its target for the night. A Doctor who skips can choose any valid target the following night.

Night effects are resolved together when the host opens the results. Players alive at the start of the night can act even if targeted earlier that night. Investigations return private results immediately. Daytime votes become visible to the room when the host opens the voting results.

A role exchange transfers role state, including investigation history and pending Two-Faced conversion. An already converted Two-Faced player exchanges the Mafia role. Successful targeted actions count as visits. The Homeless result lists each other visitor once, even if they targeted the same player more than once.

The first daytime ballot uses a unique plurality and allows self-voting. The optional lobby setting `tieBreakVote` opens a second 20-second ballot when exactly two players tie for the lead. All living players can vote to keep or eliminate both candidates. Eliminating both requires more votes than keeping both. If either candidate has an alibi, both stay in the game. Abstentions are excluded from both tallies.

The game checks for a winner after an elimination or a Two-Faced conversion. Civilians win if no Mafia member remains. Mafia wins if living civilians number no more than living Mafia members and no Maniac is alive. Don counts as Mafia. Players can view the result and return to the lobby screen while the host resets the room for the next game. If someone disconnects during a night turn, wait for reconnect. The host may finish the game if needed. Rooms allow 2–32 players and require at least one mafia-team and one civilian-team member. Remaining slots are ordinary civilians.

## Socket.IO protocol

Connect on the same origin. Install a `state` listener **before** sending commands: snapshots may arrive before the acknowledgment. Use `socket.emit('command', {type, payload}, ack)` or `socket.timeout(3000).emitWithAck(...)`. Every command requires an acknowledgment callback; errors are `{ok:false,error:'CODE'}`, successes `{ok:true,data:...}`. For all no-argument commands send `payload:{}`. No command payload may contain extra fields.

| type | payload | Permission |
|---|---|---|
| room.create | `{name}` | unauthenticated connection, becomes host |
| room.join | `{roomId,name}` | unauthenticated, lobby only |
| session.resume | `{token}` | unauthenticated, valid token |
| room.settings | `{settings:{mafia:2,detective:1,doctor:1,don:1,maniac:1,lover:1,tieBreakVote:true}}` | host, lobby |
| room.remove | `{playerId}` | host, lobby; revokes token |
| game.start | `{}` | host; all lobby players connected |
| game.advance | `{gameId,revision}` | host, phase ready, current revision |
| night.next | `{gameId,revision}` | host, previous action submitted and next night action pending, current revision |
| game.finish | `{gameId}` | host, current running game |
| game.reset | `{}` | host, finished game |
| night.submit | `{gameId,promptId,targetId}` | current living actor |
| vote.submit | `{gameId,voteId,targetId}` | living voter, once per vote |
| chat.send | `{gameId,round,channel,text}` | players during the day for `day`, living Mafia or Don during the night for `mafia`; up to 400 characters |

`room.create`, `room.join`, `session.resume` return `{roomId,participantId,kind,token}` in `data`. Token is a bearer secret; store per room in sessionStorage/localStorage (not in URL) and resume after Socket.IO reconnect. A resumed token invalidates the previous connection's authorization. A connection is bound to one participant in one room. To switch rooms, disconnect and open a fresh connection. When a host removes a connected player, the server revokes their session and sends that client a `state` event with `null`. The client clears its session and returns to the join form. Room state has no public HTTP endpoint beyond existence metadata.

Snapshots:
- Common: `roomId`, `name`, `settings`, `players` (id/name/alive/connected only), `hostConnected`, `game` (id/phase/round/lastEliminated/winner or null). During daytime voting, `game.ballot` includes the server deadline (epoch milliseconds, or null once closed) and the two candidate IDs in a runoff, with `serverTime` for countdown synchronization. Once the host opens the results, `game.dayVotes` lists first-round votes as `{playerId,targetId}` entries and `game.runoffResult` contains the runoff candidates and votes when applicable. The runoff uses `keep-both` and `eliminate-both` as targets with a fresh `voteId`.
- The host, eliminated players, and all players once the game has finished receive `host.roles`, `host.canAdvance`, `host.revision`, `host.currentActor`, `host.currentAction`, `host.votedCount`, and `host.nightProgress` (ordered entries with player ID, action, and status `pending`, `current`, or `done`). Completed night actions include `targetId`, which is null for a skipped action. Players retain `self.kind=player`. Moderator commands require `self.kind=host`.
- Player-only: `self.playerId`, `self.roleId`, `self.teammates`, `self.results`, `self.prompt` (promptId/action/targets), `self.vote` (voteId/targets), `self.nightSubmitted` (all of the player's assigned actions are complete this night), and `self.voteSubmitted` (the vote or abstention was accepted in the current voting phase). Only changed snapshots are sent. Client controls UI, never identity or game authority.
- `host.canStartNextNightAction` enables the next-action button. `self.lastNightAction` contains the player's latest submitted action and target for this night. Mafia-team snapshots include `self.mafiaVotes`, the current night's submitted target votes as `{playerId,targetId}` entries.
- Eligible viewers receive `chat` with `channel`, `canSend`, and ordered `messages` containing `id`, `playerId`, and `text`. The chat and its history are omitted from other snapshots.
- During the day, `game.discussion` contains `speakerId` and `deadline`, with `serverTime` for countdown synchronization. A null speaker ID indicates group discussion, and a null deadline indicates that its time has expired.
- A Homeless player's private `self.visit` contains `targetName` and an array of visitor names during the following daytime discussion.

Example night reply: `socket.emit('command', {type:'night.submit', payload:{gameId:state.game.id,promptId:state.self.prompt.promptId,targetId:chosenId}}, ack)`.

## Extending roles

Add a registry entry in `roles.js` with a team, flags, abilities and ordered night actions. Set `RoleFlag.NO_CONSECUTIVE_TARGET` to prevent a player from choosing the same target for the same action on consecutive nights. Reusing an existing action needs no new handler. New actions go in `actions.js`; add resolution logic for new effect kinds. Change team knowledge policy in `projections.js`. The client need not supply action names or flags in commands.

## Boundaries

In-memory state, maximum 32 rooms and 32 players/room. Fully disconnected rooms expire after one hour, lazily cleaned on commands. Per-socket limit 20 commands/second, 8 KiB messages, origin checking for browser requests, strict schemas, session checks, no dynamic method calls. These are baseline protections, not a complete public-service security audit: no IP-wide throttling, persistence, accounts, or anti-abuse invite control. Do not expose tokens in logs or browser markup; render names with textContent, not innerHTML. A person controlling the server machine can inspect all state. No third-party service credentials are bundled.

Core tests run without npm dependencies. Network test included separately; npm registry was inaccessible in the generation environment, so installation, network tests and Cloudflare operation were not verified there. All core tests and JavaScript syntax checks were run.
