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
| Workflows | `WorkflowNodeDTO.communicationEngine` / `isFlowerCommunicator()`, `FederatedTrainingFlowerAggregatorBO.isFlowerNode()` |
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
- **The FL-Net relay server and controller are not used.** For a Flower step, `FederatedTrainingSetupBO.setupRelay()`
  sets up no relay run, the Global Learning API skips the CSR and controller registration
  (`ExecutionAttemptLauncher.stageInputs()`), and the Local Learning API does not call its controller
  (`FederatedLearningProgressBO`). The only new connection across sites is the SuperNode connecting to the SuperLink.
- **One Flower training at a time per platform**, since there is one SuperLink port. `FederatedTrainingSetupBO.start()`
  (`checkNoOtherFlowerTraining`) refuses to start a training with a Flower step while another one is STARTED or
  RUNNING: HTTP 409 "Another training with a Flower tool is running (training N). Only one can run on the platform at a
  time; start this one when it has finished." The refused training stays READY. FL-Net trainings are never held back.
- **A training with a Flower step has a maximum duration**, so a hung one does not hold back the others for ever:
  `FlowerRunTimeoutBO` stops it as `ERROR` ("The training took longer than the maximum of 7 days for a training with a
  Flower tool") once it ran longer than `max-run-duration` since its start, checked every 10 minutes.
- Flower drives its own rounds (`[tool.flwr.app.config]` in the app's `pyproject.toml`), not the platform's hyperparameters.

### Architecture

```mermaid
flowchart LR
  subgraph Platform
    GLA["Global Learning API"]
    ORCHP["orch-api"]
    subgraph AGG["Aggregator attempt container"]
      ENGA["pyfedappwrap engine<br/>flwr run / list / supernode register"]
      SL["flower-superlink<br/>port 8000, TLS,<br/>--enable-supernode-auth"]
      SA["ServerApp<br/>(embedded SuperExec)"]
    end
  end

  subgraph Clinic["Clinic (one per participant)"]
    LLA["Local Learning API"]
    ORCHC["orch-api"]
    subgraph CLI["Client attempt container"]
      ENGC["pyfedappwrap engine"]
      SN["flower-supernode<br/>(supernode_entry wrapper)"]
      CA["ClientApp<br/>(embedded SuperExec)"]
    end
  end

  GLA -- "start container,<br/>publish host port -> 8000" --> ORCHP --> AGG
  GLA <-- "app websocket: start (certs), status,<br/>SuperNode keys, model upload" --> ENGA
  ENGA -- "loopback, TLS" --> SL
  SL --> SA

  GLA <-- "FL-Net websocket: training start (CA cert,<br/>superlink address), SuperNode key relay" --> LLA
  LLA -- "start container" --> ORCHC --> CLI
  LLA <-- "app websocket: start, status,<br/>SuperNode key" --> ENGC
  ENGC --> SN --> CA
  SN == "Flower Fleet API, TLS<br/>to superlink-address (host port)" ==> SL
```

| Connection | Direction | Port | Notes |
|---|---|---|---|
| SuperNode to SuperLink (Fleet API) | Clinic to platform | `superlink-address` on the host, published to `8000` in the container | TLS, SuperNode authentication. The only Flower traffic crossing sites; clinics only connect out |
| `flwr run` / `flwr list` / `flwr log` / `flwr supernode register` | Inside the aggregator container | `127.0.0.1:8000` | Same port and TLS configuration as the Fleet API (Flower 1.43+ serves Control, ServerAppIo and Fleet API on one port). Never exposed outside the container |
| Start, status, SuperNode keys, model | Existing %%DEPLOYED_PRODUCT_NAME%% websockets and REST | unchanged | No new channel between Learning APIs |

## Lifecycle of a Flower training step

### 1. Step start (Global Learning API)

`FederatedTrainingSetupBO` sets up the step:

1. `setupRelay()` detects the Flower step (`FederatedTrainingFlowerAggregatorBO.isFlowerStep()`) before the generic
   `isSupportsFederatedLearning()` check (Flower apps set that flag too) and calls `flowerClinicSlots()`.
2. `flowerClinicSlots()` reads `flnet.federated-learning.flower.superlink-address`; if it is not configured the step
   fails with `IllegalStateException` ("... superlink-address is not configured; step N uses a Flower tool ...").
3. If the step's `execution_federation` row has no certificates yet, it generates them with
   `FlowerRunCertificates.generate(superlinkAddress)` and stores them on that row. A repeated step start reuses them.
4. Each participant gets a `FederatedLearningRelayInfoDTO` slot carrying only `superlinkAddress` and `caCertificate`.
5. `addAttempts()` adds one attempt per clinic and, always for a Flower step, the platform's aggregator attempt
   (`FederatedTrainingFlowerAggregatorBO.addAttempt()`). That attempt has a federation without relay config and
   participant (which is how `isFlowerAggregator()` recognises it) and becomes the step's selected attempt, since it
   holds the model.

### 2. Aggregator startup (platform)

- `ExecutionAttemptLauncher.customizeStart()` calls `FederatedTrainingFlowerAggregatorBO#customizeContainerStart`: it sets
  `publishContainerPort=8000`, `publishHostPort` (`superlink-host-port`, else the port of `superlink-address`) and
  `needsInternetAccess=true` on the orch-api `StartWorkflowNodeDTO`.
- `ExecutionAttemptLifecycle.customizeStartup()` calls `FederatedTrainingFlowerAggregatorBO#customizeStartup`: no input
  files; a `FederatedRunConfigDTO` with `superlinkAddress`, `caCertificate`, `superlinkCertificate` and
  `superlinkPrivateKey` from the step's `execution_federation` row; then
  `FederatedRunEnricher.enrichWithFlower(start, true, config)`, which sets `communicationEngine=FLOWER` and a single
  participant with role `AGGREGATOR`.

### 3. orch-api: publishing the SuperLink port

`WorkflowNodeBO.startContainer()` takes a separate path when `publishContainerPort` is set:

- Docker only wires a published port if the container is created on its final network. The normal path (create on
  `none`, then `connectContainerToNetworks()`) loses the binding. So `DockerNetworkService.createDedicatedNetworkForPublishedPort()`
  creates the dedicated network first, `DockerAppService.startApplication(..., attachNetworkId)` creates the container on
  it with the port binding, and `joinConfiguredNetworks()` only adds networks afterwards.
- Docker cannot combine a published port with an `internal` network. A request with a published port and no internet
  access is widened to unrestricted outbound access, with a warning in the log.
- The network is named `fl-byname-<container name>-network-<uuid>`, since the container's id doesn't exist yet. A long
  container name is cut (to 70 characters), never the UUID. The network is recorded for the run in the database, so it
  is removed with the container, when the container is already gone, and when the start fails before the container
  exists (`ContainerLifecycleBO#abortStart`).
- No certificates are mounted: they travel in the start message (see above).

### 4. Clinic startup (Local Learning API)

- A Flower node always gets `needsInternetAccess` (`WorkflowNodeDetailDTO#needsInternetAccess()`), whatever the tool
  was published with: the SuperNode dials the platform's public SuperLink address, which an internal-only container
  network cannot reach. So a clinic always decides on a Flower training by hand, as for any tool that goes online.
- The clinic stores the slot as its federation config. `LearningSetupBO.customizeStartup()` sees `superlinkAddress` and calls
  `FederatedRunEnricher.enrichWithFlower(start, false, config)` (role `CLIENT`). A clinic is never the Flower coordinator.
- `LearningSetupBO.stageInputs()` stages the input data exactly as for any other training: the approved query's data is
  exported and uploaded into the attempt's input volume as `<variableName>.<type>` (e.g. `input.csv`). orch-api mounts it
  at `/mnt/input` and sets `DATA_DIR=/mnt/input`. With a TRE source nothing is staged.

### 5. Python side (`pyfedappwrap/engine/service/flower/`)

`FederatedWorkerManager._start_federated_run_flower()` handles a start with `communicationEngine == "FLOWER"`. It needs a
registered `FlowerApp` and exactly one participant.

| Module | Responsibility |
|---|---|
| `lifecycle.py` | `FlowerRunLifecycle`: `run_as_aggregator()` (SuperLink, `flwr run`, polling, model check), `register_supernode()`, `start_as_client()` / `wait_until_client_done()` (SuperNode) |
| `certs.py` | `write_superlink_tls()` (checks key/leaf/CA fit, writes `ca.crt`, `server.pem`, `server.key`), `write_ca_certificate()`, `generate_supernode_keypair()` (OpenSSH EC P-384), `generate_run_tls()` for local runs and tests |
| `cli.py` | `FlowerCli`: `flwr run`, `list`, `stop`, `supernode register` (all `--format json`) and `log --show` |
| `federation_config.py` | `ensure_local_federation()`: writes the `[superlink.flnet-local]` entry (`127.0.0.1:<port>`, `root-certificates` or `insecure`) into `$FLWR_HOME/config.toml` |
| `process.py` | `FlowerProcessSupervisor`: starts and supervises one Flower process, mirrors its output to the console log |
| `supernode_entry.py` | Wrapper around `flwr.supernode.cli.flower_supernode()` that makes the SuperNode process exit (see below) |

**Aggregator** (`run_as_aggregator`):

1. Writes the TLS files to `/tmp/fedrun/<run id>/certs/`. Incomplete or mismatched certificates end the attempt in
   `ERROR` before the SuperLink starts. So do no certificates at all in a training; only a test run
   (`FEDERATED_TEST_RUN`) without them runs `--insecure`, with a warning.
2. Starts `flower-superlink --ssl-certfile … --ssl-keyfile … --ssl-ca-certfile … --host 0.0.0.0 --port 8000 --enable-supernode-auth --disable-runtime-dependency-installation`,
   with `MODEL_DIR` set to the model directory and that directory as working directory. The app's dependencies are in
   the image, so Flower does not install them again at run time (which needed internet).
3. Waits until port 8000 accepts connections, writes the local federation entry, reports `RUNNING`, runs `flwr run <app_dir> flnet-local`.
4. Polls `flwr list flnet-local --run-id <id> --format json` every 3 s until the status starts with `finished:`.
   Up to 5 failed polls in a row (a timeout, a moment the SuperLink doesn't answer) are ridden out; the 5th ends the
   run in `ERROR`.
5. Copies the ServerApp log (`flwr log`) into the console log.
6. Result: `finished:completed` **and** `FlowerApp.model_file` written during this run → upload the model and report
   `FINISHED`. Anything else, a failed upload or the SuperLink process dying → `ERROR`.

**Clinic**:

1. Writes the CA certificate to `/tmp/fedrun/<run id>/certs/ca.crt`, generates a SuperNode key pair and registers it (see
   below). No `superlinkAddress` → `ERROR`; no CA certificate → `ERROR` in a training, `--insecure` in a test run.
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

A SuperNode that loses the SuperLink without that message failed: the clinic waits up to 60 s for the message (the
aggregator's container may stop before it arrives), then reports `ERROR`. The platform then stops the training, so an
aggregator waiting for a lost clinic does not wait forever. A SuperNode that crashed or never joined fails at once.

A tool container that stops without reporting its end, e.g. one that crashes before its app connects, fails its attempt
with "The tool's container stopped with exit code N before the tool reported its end". The run cleanup of each Learning
API (`BaseOrchRunCleanupBO`, every `flnet.orch.run-cleanup.every`, 5 minutes) asks orch-api about the containers of the
open attempts of federated trainings, FL-Net ones included. An app that disconnects after it connected already failed
its attempt before ("App closed its connection before it finished"). Anything else that hangs ends with the maximum
duration (see [Rules for a Flower step](#rules-for-a-flower-step)).

- Flower does not retry TLS errors. Behind Docker's port publishing a SuperLink that is gone looks like an accepted and
  immediately closed connection, so the SuperNode usually notices at once with an SSL/TLS error, not after `--max-wait-time`.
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
| Transport | TLS, server-authenticated only (not mTLS): SuperNodes verify the SuperLink against the run's CA (`--root-certificates`) |
| CA | A new CA per Flower step, generated by Global Learning API (`FlowerRunCertificates`, BouncyCastle). EC P-384 (`secp384r1`), `SHA256withECDSA`, valid 30 days from 1 hour back (clock skew). The CA's private key is discarded once the leaf is signed |
| SuperLink leaf | Signed by the run's CA, serverAuth EKU. SANs: host of `superlink-address` (also the CN), `127.0.0.1`, `localhost` (for the in-container `flwr` CLI) |
| Client identity | Flower SuperNode authentication: each clinic attempt generates an OpenSSH EC P-384 key pair per run; only the public key leaves the container, registered via the websocket chain above. The private key stays in `/tmp/fedrun/<run id>/supernode/` (mode 0600) |
| Control API | Only reachable over loopback inside the aggregator container |

**What is stored where**

| Data | Where | Who gets it |
|---|---|---|
| CA certificate | `execution_federation.flower_ca_certificate` | Clinics (slot `caCertificate`) and the aggregator |
| SuperLink leaf certificate | `execution_federation.flower_superlink_certificate` | Aggregator only |
| SuperLink private key | `execution_federation.flower_superlink_private_key`, cleared when the step ends (`FederatedTrainingCleanupBO#endFederation`) | Aggregator only, in its start message |
| SuperNode private keys | Clinic attempt container only | Nobody |

Private keys are not logged: `FederatedRunConfigDTO.superlinkPrivateKey` is `@ToString.Exclude`,
`FlowerRunCertificates.Material.toString()` masks the key, and the Python DTO fields and `RunTls` exclude it from `repr`.

## Configuration

Global Learning API (`FLNetConfig.FlowerConfig`):

| Property | Env variable | Meaning |
|---|---|---|
| `flnet.federated-learning.flower.superlink-address` | `FLNET_FEDERATED_LEARNING_FLOWER_SUPERLINK_ADDRESS` | `host:port` the clinics' SuperNodes dial. Its host goes into the leaf certificate's SANs, so it must be exactly what clinics connect to |
| `flnet.federated-learning.flower.superlink-host-port` | `FLNET_FEDERATED_LEARNING_FLOWER_SUPERLINK_HOST_PORT` | Host port orch-api publishes the SuperLink on. Defaults to the port of `superlink-address`; set it when a proxy or NAT maps a different port |
| `flnet.federated-learning.flower.max-run-duration` | `FLNET_FEDERATED_LEARNING_FLOWER_MAX_RUN_DURATION` | How long a training with a Flower step may run before it is stopped as failed. Default `P7D` (7 days) |
| `flnet.federated-learning.flower.max-run-duration-check-every` | `FLNET_FEDERATED_LEARNING_FLOWER_MAX_RUN_DURATION_CHECK_EVERY` | How often running trainings are checked against it. Default `10m`; the first check runs 2 minutes after startup, once the clinics reconnected |
| `flnet.federated-learning.platform-aggregator.enabled` | `FLNET_FEDERATED_LEARNING_PLATFORM_AGGREGATOR_ENABLED` | Must be `true`, since Flower steps require the platform aggregator |

- **Deployments made with the FL-Net CLI** set `superlink-address` automatically: `flnet platform init` asks for the
  Flower SuperLink port (`--flower-port`, default `9300`, in the "Network" section after the relay port) and writes
  `FLOWER_SUPERLINK_ADDRESS=<domain host>:<port>` to the platform's `.env`, which the bundle passes to
  global-learning-api. Only one Flower training runs at a time, so one port is enough.
- **`superlink-address` unset** (e.g. a hand-made deployment): a Flower step fails at step start with a clear error,
  and no port is published. Once it is set, every run uses TLS and SuperNode authentication, with no further code change.
- The platform host must accept inbound connections on that one port. It is published directly by orch-api on the host,
  not through NGINX.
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
| `V1.0.19__communication_engine.sql` | `federated_apps.communication_engine varchar(20)`, `null` = FL-Net |
| `V1.0.20__flower_platform_certificate.sql` | Table `flower_platform_certificate` (a single platform CA). Obsolete, kept so databases that already applied it still validate |
| `V1.0.21__flower_run_certificates.sql` | `execution_federation.flower_ca_certificate`, `flower_superlink_certificate`, `flower_superlink_private_key` (TEXT, `if not exists`); drops `flower_platform_certificate` `if exists` |

## Testing and debugging

### Unit and integration tests

| Repository | Tests |
|---|---|
| Learning-APIs (core) | `WorkflowNodeDetailDTOTest`, `helper/PendingRequestsTest` |
| Learning-APIs (global) | `FederatedTrainingFlowerValidationTest`, `FederatedTrainingFlowerAggregatorBOTest`, `FederatedTrainingSetupBOFlowerTest`, `FlowerRunCertificatesTest`, `FederatedTrainingBOFlowerEndTest`, `FlowerRunTimeoutBOTest`, `FederatedTrainingCleanupBOFlowerKeyTest`, `app/FederatedAppBOCommunicationEngineTest`, `feddbclient/FlowerSupernodeRegistrationBOTest` |
| Learning-APIs (local) | `LearningSetupBOTest`, `FederatedLearningProgressBOTest`, `federated/FlowerSupernodeRegistrationBOTest`, `federated/FlowerRunEndBOTest`, `core/execution/orchestrator/OrchRunCleanupFederatedTest` (in the local module, for the shared run cleanup) |
| Python-Tool-API | `tests/test_flower_certs.py`, `test_flower_cli.py`, `test_flower_federation_config.py`, `test_flower_lifecycle.py`, `test_flower_process.py`, `test_flower_supernode_entry.py`, `test_federated_worker_manager_flower_dispatch.py` |
| Orchestration-API | `WorkflowIntegrationTest` (published port, published port without internet access), `DockerNetworkServiceByNameTest` (naming and cleanup of `fl-byname-*` networks); both need a local Docker daemon |
| FL-Net-CLI | `FLNetToolBOTest`, `FLNetToolTest` (Flower template generation) |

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
- **TLS errors are not retried** by the SuperNode, so `--max-wait-time` rarely applies.
- **One port, one TLS configuration** for Control, ServerAppIo and Fleet API: the in-container `flwr` CLI needs the CA
  too (`root-certificates` in `config.toml`); `insecure = true` fails against a TLS SuperLink.
- **SuperNode keys must be OpenSSH format**; PEM keys fail with "Unsupported key type".
- **orch-api published ports:** only work when the container is created on its final network (see step 3).

### Known limitations and open items

| Item | State |
|---|---|
| `superlink-address` per deployment | `<platform domain>:9300` by default, set by `flnet platform init` (`--flower-port`); hand-made deployments must set it themselves |
| One Flower training at a time per platform | Enforced (409 on start). A hung one ends after `max-run-duration` (7 days). Running several would need multiplexing (e.g. through the relay or SNI routing), not implemented |
| Egress of the aggregator container | Unrestricted outbound access, since published ports and `internal` networks are incompatible. No per-container egress restriction |
| ClientApp input | `input_file_paths` and hyperparameters of the participant reach the engine but are not passed to the ClientApp; it uses the `input_path()` naming convention |
| Clinic end detection | Based on SuperNode output markers, which may change across Flower versions |

See also: [Federated communication layer](federated-communication/overview.md) (the FL-Net relay and controller that
Flower steps bypass), [Federated learning flow](backend/federated-learning-flow.md) and
[Federated runtime](python-tool-api/federated-runtime.md).
