---
title: Flower Integration
sidebar_position: 8
description: How %%DEPLOYED_PRODUCT_NAME%% runs Flower (flower.ai) Apps as federated training steps - architecture, run lifecycle, TLS and SuperNode authentication, configuration and debugging.
---

# Flower integration

%%DEPLOYED_PRODUCT_NAME%% can run a [Flower](https://flower.ai) App as a step of a federated training. The tool author ships
a normal Flower App (`pyproject.toml`, `ServerApp`, `ClientApp`) inside a %%DEPLOYED_PRODUCT_NAME%% Tool image. The
platform runs the Flower **SuperLink** and the **ServerApp**, each participating clinic runs a **SuperNode** and the
**ClientApp**. %%DEPLOYED_PRODUCT_NAME%% handles everything around Flower: containers, network exposure, TLS
certificates, SuperNode key registration, run status and storing the final model.

:::info Branches
The Flower work is not merged into `main` yet. It lives on `13-Support_Flower_on_the_FL_communication_layer` in
[Learning-APIs](https://github.com/FedLearnNet/Learning-APIs), [Orchestration-API](https://github.com/FedLearnNet/Orchestration-API)
and [Frontends](https://github.com/FedLearnNet/Frontends), and on `11-Support_Flower_on_the_app_template_layer` in
[Python-Tool-API](https://github.com/FedLearnNet/Python-Tool-API) and [FL-Net-CLI](https://github.com/FedLearnNet/FL-Net-CLI).
Paths on this page refer to those branches.
:::

## Overview

### Flower-tagged tools

Every federated tool has a **communication engine**, `CommunicationEngine` = `FL_NET` (default) or `FLOWER`:

| Where | What |
|---|---|
| Platform frontend | The new-app dialog (`new-app-dialog.component.ts`) has a step to choose the engine |
| Global Learning API | `AppCreateDTO.communicationEngine` (FL-Net when left out), stored on `FederatedAppEntity` (`federated_apps.communication_engine`, `null` = FL-Net). A Flower tool must support federated learning. A tool keeps its engine: an update without one (e.g. from an `app.yml` written before Flower) leaves it, one that names another engine is refused with HTTP 400 (`FederatedAppBO#keepCommunicationEngine`) |
| Workflows | `WorkflowNodeDTO.communicationEngine` / `usesFlower()`, `WorkflowNodeEntity.usesFlower()`, `FederatedTrainingFlowerAggregatorBO.isFlowerStep()` |
| Tool | `info.communicationEngine` in `app.yml`, written by `flnet tool create --communication-engine flower` and by the platform's starter project |
| Start message | `StartRunDTO.communicationEngine`, decides which path `FederatedWorkerManager` (pyfedappwrap) takes |

### Rules for a Flower step

- **The platform is always the aggregator.** `FederatedTrainingSetupBO.create()` rejects a training whose workflow contains
  a Flower node unless `platformIsCoordinator` is set (HTTP 400 with the reason); a random clinic as aggregator is not supported. The frontend
  (`create-federated-experiment`) locks the aggregator choice to the platform and shows an error if the deployment does
  not allow a platform aggregator (`flnet.federated-learning.platform-aggregator.enabled`).
- **One attempt = one container**, as for every other tool. The engine inside the container starts Flower as a child
  process; ServerApp and ClientApp run in Flower's default embedded SuperExec, so there are no extra containers.
  - The platform's aggregator attempt runs `flower-superlink` and submits the run with `flwr run`.
  - Each clinic's attempt runs `flower-supernode`, which runs the ClientApp.
- **Flower traffic goes through the controller and the relay, on ports of its own.** A clinic's SuperNode connects
  to a listener its controller opens for the run; the controller passes the requests to the relay's Flower proxy,
  which passes them to the run's SuperLink. This is separate from the FL-Net relay run (none is set up for a Flower
  step, no CSR, no FL-Net controller registration): only Flower's Fleet API passes, as HTTPS, see
  [The relay path](#3-the-relay-path).
- **%%DEPLOYED_PRODUCT_NAME%%'s end-to-end encryption, SMPC and differential privacy do not apply to Flower.** They are
  part of its own (FL-Net) communication; a Flower tool uses whatever its Flower App does. The relay and the controllers see Flower's
  messages unencrypted inside their TLS connections.
- **Several Flower trainings can run at once**: each one is a run of its own at the relay and the controllers.
- **A training with a Flower step has a maximum duration**, so a hung one does not hold back the others for ever:
  `FlowerRunTimeoutBO` stops it as `ERROR` ("The training took longer than the maximum of 10080 minutes for a training
  with a Flower tool") once the whole training, all its steps together, ran longer than `max-training-duration` since
  its start, checked every 10 minutes.
- Flower drives its own rounds (`[tool.flwr.app.config]` in the app's `pyproject.toml`), not the platform's hyperparameters.

### Architecture

```mermaid
flowchart LR
  subgraph Platform
    GLA["Global Learning API"]
    ORCHP["orch-api"]
    RELAY["relay server<br/>Flower proxy (9142, public)<br/>Flower API (9143)"]
    subgraph AGG["Aggregator attempt container"]
      ENGA["pyfedappwrap engine<br/>flwr run / list / supernode register"]
      SL["flower-superlink<br/>port 8000, TLS,<br/>--enable-supernode-auth"]
      SA["ServerApp<br/>(embedded SuperExec)"]
    end
  end

  subgraph Clinic["Clinic (one per participant)"]
    LLA["Local Learning API"]
    ORCHC["orch-api"]
    CTRL["controller<br/>Flower API (8004)<br/>run listener (8100-8199)"]
    subgraph CLI["Client attempt container"]
      ENGC["pyfedappwrap engine"]
      SN["flower-supernode<br/>(supernode_entry wrapper)"]
      CA["ClientApp<br/>(embedded SuperExec)"]
    end
  end

  GLA -- "start container" --> ORCHP --> AGG
  GLA -- "route run -> SuperLink" --> RELAY
  GLA <-- "app websocket: start (certs), status,<br/>SuperNode keys, model upload" --> ENGA
  ENGA -- "loopback, TLS" --> SL
  SL --> SA

  GLA <-- "FL-Net websocket: training start (run id),<br/>SuperNode key relay" --> LLA
  LLA -- "start container" --> ORCHC --> CLI
  LLA -- "open run" --> CTRL
  LLA <-- "app websocket: start, status,<br/>SuperNode key" --> ENGC
  ENGC --> SN --> CA
  SN == "Fleet API, TLS" ==> CTRL
  CTRL == "HTTPS + X-FLNet-Run-Id" ==> RELAY
  RELAY == "TLS (run CA), tool network" ==> SL
```

| Connection | Direction | Port | Notes |
|---|---|---|---|
| SuperNode to its controller | Inside the clinic, over the tool's network | The run's listener, `8100`-`8199` | TLS with a certificate the controller generates for the run |
| Controller to relay | Clinic to platform | The relay's public Flower port (the controller's `RELAY_ADDRESS_FLOWER`, CLI default `9300` mapped to `9142`) | HTTPS with the relay's certificate; `X-FLNet-Run-Id` names the run. The only Flower traffic crossing sites; clinics only connect out |
| Relay to SuperLink | Inside the platform, over the aggregator's network | `8000` in the container | TLS checked against the run's CA, server name `superlink`. SuperNode authentication end to end |
| `flwr run` / `flwr list` / `flwr log` / `flwr supernode register` | Inside the aggregator container | `127.0.0.1:8000` | Same port and TLS configuration as the Fleet API (Flower 1.43+ serves Control, ServerAppIo and Fleet API on one port). Never exposed outside the container |
| Start, status, SuperNode keys, model | Existing %%DEPLOYED_PRODUCT_NAME%% websockets and REST | unchanged | No new channel between Learning APIs |

## Lifecycle of a Flower training step

### 1. Step start (Global Learning API)

`FederatedTrainingSetupBO` sets up the step:

1. `setupRelay()` detects the Flower step (`FederatedTrainingFlowerAggregatorBO.isFlowerStep()`) before the generic
   `isSupportsFederatedLearning()` check (Flower apps set that flag too) and calls `flowerClinicSlots()`.
2. If the step's `execution_federation` row has no certificates yet, it generates them with
   `FlowerRunCertificates.generate()` and stores them on that row. A repeated step start reuses them.
3. Each participant gets a `FederatedLearningRelayInfoDTO` slot carrying only `flowerRunId` (the step's public id).
   Where the clinic's controller sends the run is its own configuration (`RELAY_ADDRESS_FLOWER`), not the platform's.
5. `addAttempts()` adds one attempt per clinic and, always for a Flower step, the platform's aggregator attempt
   (`FederatedTrainingFlowerAggregatorBO.addAttempt()`). That attempt has a federation without relay config and
   participant (which is how `isFlowerAggregator()` recognises it) and becomes the step's selected attempt, since it
   holds the model.

### 2. Aggregator startup (platform)

- The aggregator starts like any federated tool: orch-api puts it on a network of its own, which the controller and,
  with `container.network.relay` set, the relay join. No port is published, no internet access is added.
- Once the container runs, `ExecutionAttemptLauncher#afterStart` calls `FederatedTrainingFlowerAggregatorBO#routeAtRelay`:
  it registers the run at the relay's Flower API with the SuperLink address `<12-character container id>:8000` (Docker's
  DNS resolves the short id on the container's networks), the run's CA and server name `superlink`. A refused route
  fails the attempt.
- `ExecutionAttemptLifecycle.customizeStartup()` calls `FederatedTrainingFlowerAggregatorBO#customizeStartup`: no input
  files; a `FederatedRunConfigDTO` with `caCertificate`, `superlinkCertificate` and
  `superlinkPrivateKey` from the step's `execution_federation` row; then
  `FederatedRunEnricher.enrichWithFlower(start, true, config)`, which sets `communicationEngine=FLOWER` and a single
  participant with role `AGGREGATOR`.

### 3. The relay path

The Federated-Learning-Communication-API repository (controller and relay) has a separate Flower package on each side, on ports of its own, apart from the
FL-Net routes:

- **Controller** (`pkg/controller/flower`): a Flower API (`FLOWER_API_PORT`, default `8004`; `0` turns it off, as on the
  platform) where the Local Learning API opens a run: `POST /flower-runs {runId}` answers
  `{host, port, certificate}`. The run gets a TLS listener on the first free port of `FLOWER_PROXY_PORT_MIN`-`MAX`
  (`8100`-`8199`), with a self-signed certificate for the controller's host name (its short container id, which tool
  networks resolve). A SuperNode's address cannot carry a path, so the port tells the run. `DELETE /flower-runs/{runId}`
  closes it. The listener passes `/v1/fleet/` requests to the relay's Flower address of the controller's own
  configuration (`RELAY_ADDRESS_FLOWER`, required while the Flower API is on), so a caller of the Flower API cannot
  send a run's model updates elsewhere, adds `X-FLNet-Run-Id`, keeps Flower's own headers
  (SuperNode authentication) and streams without a size limit. It reaches the relay with the FL-Net relay client's TLS
  settings (`RELAY_MODE`/`RELAY_TLS_MODE`: a verified certificate in prod).
- **Relay** (`pkg/relayserver/flower`): an HTTPS proxy on its own public port (`RELAY_FLOWER_PORT`, `9142`) with the relay's
  certificate. Unlike the FL-Net relay port it asks no client certificate. It passes only `/v1/fleet/` (403 otherwise, e.g. for the Control API), routes by `X-FLNet-Run-Id` and checks
  the SuperLink against the run's CA. An unknown run gets 503, which the SuperNode retries (Flower gives up on 404): a
  clinic may connect before the platform has routed the run. Routes are set on the Flower API (`RELAY_FLOWER_API_PORT`,
  `9143`, bound to `RELAY_FLOWER_API_HOST` so tool networks cannot reach it): `POST /flower-runs {runId,
  superlinkAddress, caCertificate, serverName}`, `DELETE /flower-runs/{runId}`. Routes live in memory; a relay restart
  loses them. The relay then answers 503 for the running Flower trainings; their SuperNodes give up after about
  3 minutes (`--max-wait-time` 120 s plus the clinic's 60 s grace), the clinics report `ERROR` and the platform stops the
  training.
- The Global Learning API removes the route when the step ends (`FederatedTrainingCleanupBO#endFederation`).
### 4. Clinic startup (Local Learning API)

- A Flower tool gets no internet access of its own; like any federated tool its network has the controller in it.
- The clinic stores the slot as its federation config. When the step starts, `FederatedLearningProgressBO#startController`
  opens the run at the controller and stores the listener (`superlinkAddress` = `host:port`) and the controller's
  certificate (`caCertificate`) in it. `LearningSetupBO.customizeStartup()` sees `flowerRunId` and calls
  `FederatedRunEnricher.enrichWithFlower(start, false, config)` (role `CLIENT`) with only those two. A clinic is never
  the Flower coordinator. The run closes with the clinic's other controller runs (`FederatedLearningCleanupBO#stopController`).
- `LearningSetupBO.stageInputs()` stages the input data exactly as for any other training: the approved query's data is
  exported and uploaded into the attempt's input volume as `<variableName>.<type>` (e.g. `input.csv`). orch-api mounts it
  at `/mnt/input` and sets `DATA_DIR=/mnt/input`. With a TRE source nothing is staged.

### 5. Python side (`pyfedappwrap/engine/service/flower/`)

`FederatedWorkerManager._start_federated_run_flower()` handles a start with `communicationEngine == "FLOWER"`. It needs a
registered `FlowerApp` and exactly one participant.

| Module | Responsibility |
|---|---|
| `lifecycle.py` | `FlowerRunLifecycle`: `run_as_aggregator()` (SuperLink, `flwr run`, polling, model check), `register_supernode()`, `start_as_client()` / `wait_until_client_done()` (SuperNode) |
| `certs.py` | `write_superlink_tls()` (checks key/leaf/CA fit, writes `ca.crt`, `server.pem`, `server.key`), `write_ca_certificate()`, `generate_supernode_keypair()` (OpenSSH EC P-384) |
| `cli.py` | `FlowerCli`: `flwr run`, `list`, `supernode register` (all `--format json`) and `log --show` |
| `federation_config.py` | `ensure_local_federation()`: writes the `[superlink.flnet-local]` entry (`127.0.0.1:<port>`, `root-certificates`) into `$FLWR_HOME/config.toml` |
| `process.py` | `FlowerProcessSupervisor`: starts and supervises one Flower process, mirrors its output to the console log |
| `supernode_entry.py` | Wrapper around `flwr.supernode.cli.flower_supernode()` that makes the SuperNode process exit (see below) |

**Aggregator** (`run_as_aggregator`):

1. Writes the TLS files to `/tmp/fedrun/<run id>/certs/`. Incomplete or mismatched certificates end the attempt in
   `ERROR` before the SuperLink starts, as do no certificates at all: the SuperLink always runs with TLS and SuperNode
   authentication, there is no `--insecure` mode.
2. Starts `flower-superlink --ssl-certfile … --ssl-keyfile … --ssl-ca-certfile … --host 0.0.0.0 --port 8000 --enable-supernode-auth --disable-runtime-dependency-installation`,
   with `MODEL_DIR` set to the model directory and that directory as working directory. The app's dependencies are in
   the image, so Flower does not install them again at run time (which needed internet).
3. Waits until port 8000 accepts connections, writes the local federation entry, reports `RUNNING`, runs `flwr run <app_dir> flnet-local`.
4. Polls `flwr list flnet-local --run-id <id> --format json` every 3 s until the status starts with `finished:`.
   Up to 5 failed polls in a row (a timeout, a moment the SuperLink doesn't answer) are ridden out; the 5th ends the
   run in `ERROR`.
5. Copies the ServerApp log (`flwr log`) into the console log.
6. Result: `finished:completed` **and** `FlowerApp.model_file` written during this run → upload the model and report
   `FINISHED`. Anything else, a failed upload or the SuperLink process dying → `ERROR`. The SuperLink stops only after
   this report: the clinics' SuperNodes stay connected until the platform, having recorded the end, sends them
   `FLOWER_RUN_ENDED`, however long the upload takes.

**Clinic**:

1. Writes the certificate it got (its controller's) to `/tmp/fedrun/<run id>/certs/ca.crt`, generates a SuperNode key pair and registers it (see
   below). No `superlinkAddress` or no CA certificate → `ERROR`; the SuperNode always connects with TLS.
2. Starts `flower-supernode --superlink <superlink-address> --max-wait-time 120 --root-certificates … --auth-supernode-private-key …`
   through `supernode_entry`.
3. Reports `FINISHED` once the platform sends `FLOWER_RUN_ENDED` (see [How a clinic attempt ends](#7-how-a-clinic-attempt-ends)),
   `ERROR` otherwise. The clinic uploads no model.

### 6. SuperNode registration

With TLS the SuperLink runs `--enable-supernode-auth` and only admits registered keys. The public key travels over the
existing authenticated websockets, so a key is only registered for a clinic that takes part in the training:

```mermaid
sequenceDiagram
  participant CT as Clinic tool
  participant LLA as Local Learning API
  participant GLA as Global Learning API
  participant AT as Aggregator tool
  CT->>LLA: FLOWER_SUPERNODE_KEY (request id, OpenSSH public key)
  LLA->>GLA: FLOWER_SUPERNODE_KEY (+ experiment, node id, clinic id)
  GLA->>GLA: clinic in experiment? Flower aggregator attempt of that step connected?
  GLA->>AT: FLOWER_SUPERNODE_KEY
  AT->>AT: flwr supernode register <key> flnet-local
  AT->>GLA: FLOWER_SUPERNODE_REGISTERED (success / error)
  GLA->>LLA: FLOWER_SUPERNODE_REGISTERED
  LLA->>CT: FLOWER_SUPERNODE_REGISTERED
```

- Classes: `FlowerSupernodeRegistrationBO` in both Learning APIs (global: `api/feddbclient`, local:
  `api/learning/project/run/federated`), DTOs `FlowerSupernodeKeyDTO`, `FlowerSupernodeKeyRequestDTO`,
  `FlowerSupernodeRegisteredDTO`, message types in `AppMessageTypeEnum` and `FedDBClientTypeEnum`.
- Nothing is persisted. The clinic re-sends the same request id every 10 s until it gets a successful answer, and gives up
  after 600 s. Both Learning APIs keep a forwarded request in memory until the answer comes back, at most 15 minutes
  (`PendingRequests`), so an aggregator that dies mid-registration leaves nothing behind. A refusal such as "aggregator not connected yet" just means "ask again". Registering a key twice is
  treated as success.
- Every refusal for a foreign clinic, experiment or step returns the same message, so a client cannot probe what exists.
- The SuperNode starts only after a successful registration.

### 7. How a clinic attempt ends

A SuperNode is long-running and has no "run finished" signal, so the platform sends one. When the aggregator attempt of a
Flower step ends as `FINISHED`, the Global Learning API sends `FLOWER_RUN_ENDED` (experiment, node id) to the clinics of
the training (`FederatedTrainingBO#aggregatorEndedTransactional`). Each Local Learning API passes it on to the app of its
running attempt in that step (`FlowerRunEndBO`), and the app stops its SuperNode and reports `FINISHED`.

The message is not lost when a clinic misses it:

- **A clinic that was disconnected** gets it again when it reconnects: it reports its ongoing trainings
  (`CURRENT_LEARNINGS`), and the Global Learning API sends `FLOWER_RUN_ENDED` for each of them whose Flower aggregator
  finished while the step still waits for the clinics (`FederatedTrainingFlowerAggregatorBO#findEndedFlowerRunsTransactional`).
- **An app whose SuperNode has not started yet**, e.g. still registering its key, or left out because the strategy
  needed fewer nodes, remembers the end: it does not start its SuperNode and reports `FINISHED`.

A SuperNode that loses the SuperLink without that message failed: the clinic waits up to 60 s for the message (the
aggregator's container may stop before it arrives), then reports `ERROR`. The platform then stops the training, so an
aggregator waiting for a lost clinic does not wait forever. A SuperNode that crashed or never joined fails at once.

A tool container that stops without reporting its end, e.g. one that crashes before its app connects, fails its attempt
with "The tool's container stopped with exit code N before the tool reported its end". The run cleanup of each Learning
API (`BaseOrchRunCleanupBO`, every `flnet.orch.run-cleanup.every`, 5 minutes) asks orch-api about the containers of the
open attempts of federated trainings, FL-Net ones included. An app that disconnects after it connected already failed
its attempt before ("App closed its connection before it finished"). Anything else that hangs ends with the maximum
duration (see [Rules for a Flower step](#rules-for-a-flower-step)).

- Flower does not retry TLS errors, but retries 502/503/504. A SuperLink that is gone gives 502 from the relay, so the
  SuperNode keeps retrying until the platform's `FLOWER_RUN_ENDED` arrives or `--max-wait-time` passes.
- Flower 1.44's `flower-supernode` does not exit after losing the SuperLink: its runtime HTTP API runs in a non-daemon
  thread that only Flower's exit handlers stop. `supernode_entry.py` calls `flower_supernode()`, prints a marker
  (`pyfedappwrap: flower-supernode lost the SuperLink` or `... crashed`), runs Flower's exit handlers and calls `os._exit`.
- `wait_until_client_done()` watches the output for these markers (and Flower's `Giving up reconnection`) and stops the
  process itself if it is still alive 5 s after the end.

### 8. The model

- The SuperLink, and so the ServerApp it spawns, runs with `MODEL_DIR` = `system_settings.model_dir` and that directory
  as working directory. The template's `model_dir()` helper (`task.py`) returns it.
- The tool declares the file name: `FlowerApp(app_dir="flower_app", model_file="model.npz")`. It must be a plain file
  name inside `MODEL_DIR`. `model_file=None` means the app produces no model and nothing is checked or uploaded.
- After `finished:completed` the engine checks the file exists and was modified during this run, then uploads it with
  `upload_model_file()` to the Global Learning API (`ExecutionAttemptService.uploadModel` → `FederatedTrainingAggregatorBO.storeModel`).

## Security model

| Aspect | Design |
|---|---|
| Transport | Three TLS hops, server-authenticated only (not mTLS): the SuperNode checks its controller's run certificate, the controller the relay's certificate, the relay the SuperLink against the run's CA. The relay and the controllers see Flower's messages; %%DEPLOYED_PRODUCT_NAME%%'s end-to-end encryption, SMPC and differential privacy do not apply |
| CA | A new CA per Flower step, generated by Global Learning API (`FlowerRunCertificates`, BouncyCastle). EC P-384 (`secp384r1`), `SHA256withECDSA`, valid 30 days from 1 hour back (clock skew). The CA's private key is discarded once the leaf is signed |
| SuperLink leaf | Signed by the run's CA, serverAuth EKU. SANs: `superlink` (also the CN, the name the relay checks), `127.0.0.1`, `localhost` (for the in-container `flwr` CLI) |
| Client identity | Flower SuperNode authentication: each clinic attempt generates an OpenSSH EC P-384 key pair per run; only the public key leaves the container, registered via the websocket chain above. The private key stays in `/tmp/fedrun/<run id>/supernode/` (mode 0600) |
| Control API | Only reachable inside the aggregator container and its network; the relay and controllers refuse every path but `/v1/fleet/` |
| Run id | The step's public id. Only routes; the SuperLink still admits only registered SuperNode keys |

**What is stored where**

| Data | Where | Who gets it |
|---|---|---|
| CA certificate | `execution_federation.flower_ca_certificate` | The relay (route) and the aggregator |
| Controller run certificate | The clinic's controller memory and federation config | That clinic's tool |
| SuperLink leaf certificate | `execution_federation.flower_superlink_certificate` | Aggregator only |
| SuperLink private key | `execution_federation.flower_superlink_private_key`, cleared when the step ends (`FederatedTrainingCleanupBO#endFederation`) | Aggregator only, in its start message |
| SuperNode private keys | Clinic attempt container only | Nobody |

Private keys are not logged: `FederatedRunConfigDTO.superlinkPrivateKey` is `@ToString.Exclude`,
`FlowerRunCertificates.Material.toString()` masks the key, and the Python DTO fields and `RunTls` exclude it from `repr`.

## Configuration

Global Learning API (`FLNetConfig.FlowerConfig`):

| Property | Env variable | Meaning |
|---|---|---|
| `quarkus.rest-client.relay-flower-api.url` | `QUARKUS_REST_CLIENT_RELAY_FLOWER_API_URL` | The relay's Flower API, default `http://relay-server:9143` |
| `flnet.federated-learning.flower.max-training-duration` | `FLNET_FEDERATED_LEARNING_FLOWER_MAX_TRAINING_DURATION` | How long a training with a Flower step may run, all its steps together, before it is stopped as failed. Default `P7D` (7 days) |
| `flnet.federated-learning.flower.max-training-duration-check-every` | `FLNET_FEDERATED_LEARNING_FLOWER_MAX_TRAINING_DURATION_CHECK_EVERY` | How often running trainings are checked against it. Default `10m`; the first check runs 2 minutes after startup, once the clinics reconnected |
| `flnet.federated-learning.platform-aggregator.enabled` | `FLNET_FEDERATED_LEARNING_PLATFORM_AGGREGATOR_ENABLED` | Must be `true`, since Flower steps require the platform aggregator |

Local Learning API: `quarkus.rest-client.controller-flower-api.url` (`QUARKUS_REST_CLIENT_CONTROLLER_FLOWER_API_URL`),
the controller's Flower API, `http://controller:8004` in the client bundle.

Clinic controller: `RELAY_ADDRESS_FLOWER`, `host:port` of the relay's public Flower proxy. The host must match the
relay's TLS certificate. The client bundle sets it to `${GLOBAL_FEDERATION_HOST}:${GLOBAL_FLOWER_PORT}`.

orch-api on the platform: `container.network.relay` (`CONTAINER_NETWORK_RELAY`, `<relay container>:<port>`), so the
relay joins the aggregator's network.

- **Deployments made with the FL-Net CLI** set all of it: `flnet platform init` asks for the relay's Flower port
  (`--flower-port`, default `9300`, in the "Network" section after the relay port), publishes it on the relay
  (`EXPOSED_RELAY_FLOWER_PORT`, to `9142`). The platform therefore opens one more port than without Flower, on the
  relay, not through NGINX. `flnet client init` sets the clinic's side: `GLOBAL_FLOWER_PORT` is the joined network's
  `flower-port` (`flnet.networks.<key>.flower-port`, default `9300`), or `--platform-flower-port` for a custom network
  (asked after the relay port). A platform whose Flower port is not `9300` must tell its clinics.
- **`RELAY_ADDRESS_FLOWER` unset** on a clinic's controller with the Flower API on: the controller does not start.
- **Container-internal SuperLink port:** `8000` (`FederatedTrainingFlowerAggregatorBO.SUPERLINK_CONTAINER_PORT`, pyfedappwrap `DEFAULT_SUPERLINK_PORT`).
- **Flower version:** built and verified on Flower 1.43, runs on 1.44.0. The template pins `flwr==1.44.0`, since
  pyfedappwrap relies on Flower's command line, output and an internal module. Recheck the SuperNode exit behaviour
  before moving to a newer version.
- **`cryptography`:** pyfedappwrap pins `cryptography>=42,<51`, because flwr 1.43 itself requires `>=50,<51`.

## Writing a Flower tool

Scaffold a tool with the FL-Net-CLI (templates in `src/main/resources/templates/tool/flower/`):

```bash
flnet tool create my-flower-tool --type analysis --federated --communication-engine flower
```

`--communication-engine flower` requires `--federated`. The generated project:

| File | Purpose |
|---|---|
| `main.py` | `engine.register_flower(FlowerApp(app_dir="flower_app", model_file="model.npz"))` |
| `app.yml` | Tool metadata with `info.communicationEngine: FLOWER`; hyperparams, input and output are empty (Flower config lives in `pyproject.toml`) |
| `requirements.txt` | `FL-Net-Python-Tool-API`, `flwr==1.44.0` (also provides `flower-superlink`/`flower-supernode`) and the Flower App's dependencies, baked into the image |
| `flower_app/pyproject.toml` | A normal Flower App: `[tool.flwr.app.components]` (`serverapp`, `clientapp`), run config in `[tool.flwr.app.config]` (e.g. `num-server-rounds`) |
| `flower_app/<package>/server_app.py` | `ServerApp` with `FedAvg`; saves the final model to `model_dir() / "model.npz"` |
| `flower_app/<package>/client_app.py` | `ClientApp` with `@app.train()` / `@app.evaluate()`; reads this site's data |
| `flower_app/<package>/task.py` | `get_initial_model()`, `input_path(name, file_type="csv")` (= `DATA_DIR/<name>.<file_type>`, `/mnt/input` in a clinic), `model_dir()` |

- Keep `model_file` in `main.py` and the file name in `server_app.py` in sync, or the run ends in `ERROR`.
- The tool never calls `flwr` itself; `send_metric`/`self.logger` of `BaseApp` don't apply, use Flower's logging.
- See the generated tool's `README.md` (template: `src/main/resources/templates/tool/README.md`) and the general
  [Create a Federated Learning Tool](../tool-dev/create-federated-tool.md) guide.

## Database

Flyway migrations in `global-learning-api/src/main/resources/db/migration/`:

| Migration | Change |
|---|---|
| `V1.0.19__flower.sql` | `federated_apps.communication_engine varchar(20)` (`null` = FL-Net); `execution_federation.flower_ca_certificate`, `flower_superlink_certificate`, `flower_superlink_private_key` (TEXT) |

## Testing and debugging

### Unit and integration tests

| Repository | Tests |
|---|---|
| Learning-APIs (core) | `WorkflowNodeDetailDTOTest`, `helper/PendingRequestsTest` |
| Learning-APIs (global) | `FederatedTrainingFlowerValidationTest`, `FederatedTrainingFlowerAggregatorBOTest`, `FederatedTrainingSetupBOFlowerTest`, `FlowerRunCertificatesTest`, `FederatedTrainingBOFlowerEndTest`, `FlowerRunTimeoutBOTest`, `FederatedTrainingCleanupBOFlowerKeyTest`, `app/FederatedAppBOCommunicationEngineTest`, `feddbclient/FlowerSupernodeRegistrationBOTest` |
| Learning-APIs (local) | `LearningSetupBOTest`, `FederatedLearningProgressBOTest`, `federated/FederatedLearningCleanupBOFlowerTest`, `federated/FlowerSupernodeRegistrationBOTest`, `federated/FlowerRunEndBOTest`, `core/execution/orchestrator/OrchRunCleanupFederatedTest` (in the local module, for the shared run cleanup) |
| Python-Tool-API | `tests/test_flower_certs.py`, `test_flower_cli.py`, `test_flower_federation_config.py`, `test_flower_lifecycle.py`, `test_flower_process.py`, `test_flower_supernode_entry.py`, `test_federated_worker_manager_flower_dispatch.py` |
| Federated-Learning-Communication-API | `pkg/relayserver/flower/server_test.go` (the whole path: client, controller listener, relay, TLS SuperLink; refusals, foreign CA, a 10 MiB body), `pkg/controller/flower/runs_test.go` |
| FL-Net-CLI | `FLNetToolBOTest`, `FLNetToolTest` (Flower template generation), `FLNetDeploymentModelTest`, `FlnetCommandTest` (Flower port) |

### Console logs

An attempt's console log (container stdout, stored by orch-api) shows:

| Prefix | Source |
|---|---|
| `[flower]` | pyfedappwrap milestones: SuperLink listening (TLS/auth), run submitted, status changes, SuperNode registered, model saved; on clinics: SuperNode connecting, run ended |
| `[flower-superlink]` / `[flower-supernode]` | The Flower process output, without colours, `uvicorn.access` lines and the update-notice box |
| `[ServerApp]` | The ServerApp log after the run (strategy, every round, final results), fetched with `flwr log` |

A clinic log normally ends with `[flower] Run ended: the platform's aggregator finished it`. An SSL/TLS handshake error
just before it is the aggregator's container stopping, not a failure.

### Flower quirks

- **Minimum nodes:** `FedAvg` defaults to `min_train_nodes`, `min_evaluate_nodes` and `min_available_nodes` of 2. With
  fewer connected SuperNodes the run stays `running` ("Waiting for nodes to connect"). The platform's attempt is not a
  Flower node; only clinics count. Adjust the strategy for trainings with a single clinic.
- **SuperNode has no "run finished" signal and does not exit (1.44)** after losing the SuperLink, see
  [How a clinic attempt ends](#7-how-a-clinic-attempt-ends).
- **TLS errors and 404 are not retried** by the SuperNode, 502/503/504 are; the relay answers 503 for a run it does not know yet.
- **One port, one TLS configuration** for Control, ServerAppIo and Fleet API: the in-container `flwr` CLI needs the CA
  too (`root-certificates` in `config.toml`); `insecure = true` fails against a TLS SuperLink.
- **SuperNode keys must be OpenSSH format**; PEM keys fail with "Unsupported key type".

### Known limitations and open items

| Item | State |
|---|---|
| Kubernetes | **Flower is not supported on Kubernetes yet.** The CLI's Kubernetes manifests carry the Flower settings as a starting point, but on Kubernetes the clinic's controller hands out its container id as the SuperNode's host name, its Service lacks the run ports `8100`-`8199`, the relay routes to `<aggregator container id>:8000`, and the Flower APIs listen on all interfaces of the pod (`FLOWER_API_HOST`, `RELAY_FLOWER_API_HOST` are empty), so other pods of the namespace reach them. Flower trainings need the Docker or DinD runtime |
| The relay's Flower port per clinic | `9300` by default on both sides; a platform with another `--flower-port` needs every clinic to set the same (`--platform-flower-port`, or `flower-port` of a named network) |
| Relay routes in memory | A relay restart loses the routes of running Flower trainings; their clinics fail after about 3 minutes and the trainings end in `ERROR` |
| Runs per clinic controller | At most 100 open Flower runs (ports `8100`-`8199`) |
| ClientApp input | `input_file_paths` and hyperparameters of the participant reach the engine but are not passed to the ClientApp; it uses the `input_path()` naming convention |
| Clinic end detection | Based on SuperNode output markers, which may change across Flower versions |

See also: [Federated communication layer](federated-communication/overview.md) (the FL-Net relay and controller, whose
servers Flower steps share), [Federated learning flow](backend/federated-learning-flow.md) and
[Federated runtime](python-tool-api/federated-runtime.md).
