# HireBoat deployment guide (two GitHub repositories)

This guide assumes you have already pushed the project to two GitHub repositories:

- **Backend repository:** the contents of the local `backend/` directory. Its root contains `go.mod`, `go.sum`, `main.go`, and the Go packages.
- **Frontend repository:** the contents of the local `frontend/` directory. Its root contains `package.json`, `package-lock.json`, `vite.config.js`, and `src/`.

The commands below use placeholder names. Replace `YOUR_GITHUB_USER`, `YOUR_BACKEND_REPO`, `YOUR_FRONTEND_REPO`, `YOUR_VM_IP`, and `YOUR_DOMAIN` with your own values. Do not paste passwords, API keys, private keys, résumé files, or database files into this guide or into Git.

## 0. Understand the target architecture

HireBoat is currently a personal, single-user app. It has no login. The backend stores your profile, application history, résumé text, uploaded résumé files, and generated PDFs in SQLite and files beneath its data directory. **Do not expose this app to the public internet until an authentication gate protects it.** A random person who can reach the app can otherwise reach personal data and change it.

The two-repository deployment will run as two containers:

```text
Browser
  │ HTTPS (one hostname, protected by Cloudflare Access)
  ▼
Cloudflare Tunnel
  ▼
K3s on one Linux VM
  ├── frontend pod: Nginx serves React and proxies /api to the backend Service
  └── backend pod: Go API + scheduler ── persistent volume at /data (SQLite + uploads)
```

The browser uses relative `/api/...` URLs (`frontend/src/api.js`), so serving the frontend and API under the **same hostname** avoids browser CORS configuration. The Vite proxy in `vite.config.js` is for local development only; Nginx will proxy `/api` in production.

This design deliberately uses one backend pod and one SQLite data volume. Do not scale the backend Deployment above one replica: multiple replicas writing to the same SQLite database are not a safe setup. A Kubernetes PersistentVolumeClaim keeps data across pod restarts, but it is not a backup; arrange separate backups too.

## 1. Prepare the two repositories

### 1.1 Confirm each repository has the right root

Open each GitHub repository and confirm it has the expected files at the repository root:

**Backend repository**

```text
go.mod
go.sum
main.go
config/
controller/
jobsources/
routes/
...
```

**Frontend repository**

```text
package.json
package-lock.json
index.html
vite.config.js
src/
public/
...
```

If you uploaded the whole `JobPortal` parent into both repositories, correct that first. Each repository should contain only its respective app and its deployment files. A `.git` folder should not be copied into either repo.

### 1.2 Check ignore rules and repository visibility

Keep these out of Git:

- `backend/.env` and all real API keys
- `backend/data/` (database, r?sum? uploads, and generated data)
- `frontend/node_modules/` and `frontend/dist/`
- SSH private keys, kubeconfig files, cloud credentials, and Cloudflare tunnel tokens

The project `.gitignore` lists the local backend environment/data and frontend build/dependency folders. Check that `.env`, SQLite files, uploaded r?sum?s, generated PDFs, and credentials are not already tracked. If a secret or personal data was committed previously, deleting it in a later commit does not remove it from Git history; rotate exposed keys and treat the data as disclosed.

You may keep the source repositories private. The workflow below publishes container images to GHCR. A public GHCR image can be pulled without credentials; for private images, configure a Kubernetes image pull secret as described later.

### 1.3 Make a deployment branch and use small commits

Create a working branch in each local repository before adding the Docker and CI files:

```powershell
git switch -c deploy/containers
```

Run that command from the respective local repository directory. Commit/push the backend deployment changes to the backend remote, and the frontend deployment changes to the frontend remote. This guide is itself in the frontend repository as `DEPLOYMENT_GUIDE.md`.

## 2. Add a Docker image for the Go backend

Create `Dockerfile` in the **backend repository root**:

```dockerfile
# Build HireBoat. The SQLite driver is pure Go, so a static Linux binary works.
FROM golang:1.26-alpine AS build
WORKDIR /src
COPY go.mod go.sum ./
RUN go mod download
COPY . .
RUN CGO_ENABLED=0 GOOS=linux go build -trimpath -ldflags="-s -w" -o /out/hireboat .

# Keep the runtime image small. The service writes runtime state only under /data.
FROM gcr.io/distroless/static-debian12:nonroot
WORKDIR /app
COPY --from=build /out/hireboat /app/hireboat
ENV HOST=0.0.0.0 PORT=8082 DATA_DIR=/data TIMEZONE=Asia/Kolkata
EXPOSE 8082
USER 65532:65532
ENTRYPOINT ["/app/hireboat"]
```

Create `.dockerignore` in the backend repository root:

```text
.git
.env
data
*.db
*.db-shm
*.db-wal
*.pdf
```

Important configuration notes:

- Set `HOST=0.0.0.0` in a container. The app default is `127.0.0.1`, which only accepts loopback traffic and cannot be reached through a Kubernetes Service.
- `DATA_DIR=/data` puts runtime state on the mounted volume. The Go config uses environment variables, so no production `.env` file is required.
- No job-source API keys are needed for the sources enabled by default. Add optional JSearch/Adzuna keys as Kubernetes Secret values, never as Docker `ENV`, Docker build arguments, or committed files.
- The Go process also starts the morning/evening scheduler. A single backend pod means there is one scheduler. Its jobs only run while this pod is running.
- This backend image does not contain the frontend. In `backend/main.go`, the static directory points to `../frontend/dist`; when that directory is absent, the backend router still serves API routes. Nginx in the frontend container will serve the UI and route `/api` to this backend.

Build and run locally from the backend repository directory (Docker Desktop must be running):

```powershell
docker build -t hireboat-backend:local .
docker run --rm -p 8082:8082 -e HOST=0.0.0.0 -e PORT=8082 -e DATA_DIR=/data -v hireboat-data:/data hireboat-backend:local
```

In another terminal, check `http://localhost:8082/api/health`. The named Docker volume preserves data when the container is removed. Do not use a real résumé/database in a public test environment.

## 3. Add a Docker image for the React frontend

Create `nginx.conf` in the **frontend repository root**:

```nginx
server {
    listen 8080;
    server_name _;
    root /usr/share/nginx/html;
    index index.html;
    client_max_body_size 12m;

    # The API path stays on the same hostname as the frontend. The Go handler
    # accepts requests below /api, including /api/health and résumé uploads.
    location /api/ {
        proxy_pass http://hireboat-backend:8082;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 120s;
    }

    # Vite/React Router URLs such as /jobs/12 must load index.html on refresh.
    location / {
        try_files $uri $uri/ /index.html;
    }
}
```

Create `Dockerfile` in the frontend repository root:

```dockerfile
FROM node:22-alpine AS build
WORKDIR /src
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM nginx:stable-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /src/dist /usr/share/nginx/html
EXPOSE 8080
```

Create `.dockerignore` in the frontend repository root:

```text
.git
node_modules
dist
.env
.env.*
```

The `client_max_body_size 12m` accommodates the backend's résumé upload limit (10 MB) plus multipart overhead. Keep the Nginx proxy's `proxy_pass` without a trailing path: that preserves `/api/...` when forwarding to the backend Service.

Build and run locally:

```powershell
docker build -t hireboat-frontend:local .
```

For a complete local two-container check, first build the backend image from the backend repository and then run these commands from any PowerShell window with Docker Desktop running:

```powershell
docker network create hireboat-net
docker volume create hireboat-data
docker run -d --name hireboat-backend --network hireboat-net --network-alias hireboat-backend -e HOST=0.0.0.0 -e PORT=8082 -e DATA_DIR=/data -v hireboat-data:/data hireboat-backend:local
docker run -d --name hireboat-frontend --network hireboat-net -p 8080:8080 hireboat-frontend:local
```

Browse to `http://localhost:8080` and verify the UI and `/api/health` work before pushing images. To stop and remove the temporary containers/network while retaining the local named volume, run `docker rm -f hireboat-frontend hireboat-backend` and `docker network rm hireboat-net`. Remove the volume only if you are sure its local data can be deleted: `docker volume rm hireboat-data`.

## 4. Create GitHub Container Registry (GHCR) packages

Use one package per repository:

```text
ghcr.io/YOUR_GITHUB_USER/YOUR_BACKEND_REPO
ghcr.io/YOUR_GITHUB_USER/YOUR_FRONTEND_REPO
```

GitHub Actions can publish using its automatically created `GITHUB_TOKEN`; do not create or store a personal access token just for normal workflow publishing. The package name is lower-case. If you select private packages, ensure the Kubernetes cluster can authenticate to GHCR. For the easiest single-user deployment, public images are operationally simpler, but they reveal the built app image and source files included in it. Never put secrets or personal data in the image.

On GitHub, open each repo's **Settings → Actions → General → Workflow permissions** and allow **Read and write permissions** so its workflow can publish a package. You can reduce permissions in YAML as shown below.

## 5. Add CI and image publishing workflows

The workflow builds an image whenever code reaches `main`, tags it with the commit SHA, and publishes it to GHCR. The SHA tag is immutable and makes rollback/review easier than deploying a moving `latest` tag.

**For this checked-out project layout:** the repository root contains both `backend/` and `frontend/`. I added a ready-to-run CI workflow at [`.github/workflows/ci.yml`](../.github/workflows/ci.yml). Commit and push that file to GitHub; Actions will run Go tests/build and the frontend production build for pull requests and pushes to `main`. This is CI only: it does not publish Docker images or deploy to Kubernetes. Sections 5.1 and 5.2 below show image publishing workflows for the separate-backend/separate-frontend-repository layout described at the top of this guide. Use those examples only if you actually split the source into two repositories.

To enable CI in GitHub, push the workflow file, open the repository's **Actions** tab, and allow Actions if GitHub prompts you. Open the first run and check that both **Backend checks** and **Frontend checks** are green. Open a pull request and verify the workflow runs there too. In **Settings → Branches** (or repository rulesets), add a rule for `main` and require the **Backend checks** and **Frontend checks** jobs to pass before merging. If your default branch has a different name, change `main` in `.github/workflows/ci.yml` to that branch name.

### 5.1 Backend workflow

Create `.github/workflows/image.yml` in the **backend repository**:

```yaml
name: Backend image

on:
  push:
    branches: [main]
  workflow_dispatch:

permissions:
  contents: read
  packages: write

jobs:
  build-and-push:
    runs-on: ubuntu-latest
    steps:
      - name: Check out source
        uses: actions/checkout@v4

      - name: Set up Docker Buildx
        uses: docker/setup-buildx-action@v3

      - name: Log in to GHCR
        uses: docker/login-action@v3
        with:
          registry: ghcr.io
          username: ${{ github.actor }}
          password: ${{ secrets.GITHUB_TOKEN }}

      - name: Build and publish image
        uses: docker/build-push-action@v6
        with:
          context: .
          push: true
          tags: |
            ghcr.io/YOUR_GITHUB_USER/YOUR_BACKEND_REPO:${{ github.sha }}
            ghcr.io/YOUR_GITHUB_USER/YOUR_BACKEND_REPO:latest
```

Replace both placeholders with lower-case GitHub owner and package/repository names. `latest` is convenient for humans; Kubernetes deployments below use the SHA tag.

### 5.2 Frontend workflow

Create `.github/workflows/image.yml` in the **frontend repository** with the same structure, changing the name and image path:

```yaml
name: Frontend image

on:
  push:
    branches: [main]
  workflow_dispatch:

permissions:
  contents: read
  packages: write

jobs:
  build-and-push:
    runs-on: ubuntu-latest
    steps:
      - name: Check out source
        uses: actions/checkout@v4

      - name: Set up Docker Buildx
        uses: docker/setup-buildx-action@v3

      - name: Log in to GHCR
        uses: docker/login-action@v3
        with:
          registry: ghcr.io
          username: ${{ github.actor }}
          password: ${{ secrets.GITHUB_TOKEN }}

      - name: Build and publish image
        uses: docker/build-push-action@v6
        with:
          context: .
          push: true
          tags: |
            ghcr.io/YOUR_GITHUB_USER/YOUR_FRONTEND_REPO:${{ github.sha }}
            ghcr.io/YOUR_GITHUB_USER/YOUR_FRONTEND_REPO:latest
```

Each repository runs its own workflow. A successful workflow appears under that repository's **Actions** tab. The first run may ask you to confirm the workflow. Open the **Packages** page on GitHub and check that the image was created. If images should be public, open package **Package settings** and change visibility to public after checking it contains no secrets.

### 5.3 CI checks

Continuous Integration (CI) means GitHub Actions checks every proposed change before it is merged. For this project, CI should run Go tests and a Go build for the backend, and install/build the frontend. The image publishing workflow must depend on those checks, so a failed check never publishes an image.

The workflows in Sections 5.1 and 5.2 are image publishing workflows. To make them CI workflows as well, add a validation job that runs on pull requests and pushes, and make `build-and-push` depend on it. Add these jobs under `jobs:` in the corresponding workflow. Keep the backend and frontend workflow in their respective repositories.

Backend validation job:

```yaml
  validate:
    runs-on: ubuntu-latest
    steps:
      - name: Check out source
        uses: actions/checkout@v4
      - name: Set up Go from go.mod
        uses: actions/setup-go@v5
        with:
          go-version-file: go.mod
          cache-dependency-path: go.sum
      - name: Run Go tests
        run: go test ./...
      - name: Compile backend
        run: go build ./...
```

Frontend validation job:

```yaml
  validate:
    runs-on: ubuntu-latest
    steps:
      - name: Check out source
        uses: actions/checkout@v4
      - name: Set up Node.js
        uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: npm
          cache-dependency-path: package-lock.json
      - name: Install locked dependencies
        run: npm ci
      - name: Build frontend
        run: npm run build
```

For each workflow, add a pull request trigger while keeping publishing limited to pushes to `main`:

```yaml
on:
  pull_request:
  push:
    branches: [main]
  workflow_dispatch:
```

Then put `needs: validate` at the same indentation level as `runs-on:` inside the existing `build-and-push` job. This makes the image job wait for validation. If publishing on pull requests is unwanted, this workflow trigger still runs the job on pull requests, so add `if: github.event_name != 'pull_request'` to `build-and-push`; validation still runs for the pull request. Never give fork pull requests deploy credentials. The workflow's existing `packages: write` permission is needed only to publish images; validation jobs can use read-only permissions if you split them into separate workflows.

To check the setup: open the repository's **Actions** tab after pushing a branch or opening a pull request, click the run, and confirm the validation job is green. Merge only after it passes. On a push to `main`, confirm the image job also completes and the commit-SHA image appears under **Packages**. Do not add `.env`, résumé files, database files, SSH private keys, or cloud credentials to GitHub Actions. The build does not need production API keys.

## 6. Create a low-cost Linux Kubernetes host

### Choice A — learn locally first (no hosting bill)

Install Docker Desktop and `kubectl` on Windows, then install `k3d` or Minikube. This gives you a local Kubernetes cluster for practice; it is not available as a public site while your computer is off. Use a dummy data volume while learning.

### Choice B — one VM with K3s for the hosted version

For a personal project, use a single Linux VM and install K3s (a lightweight Kubernetes distribution). A managed Kubernetes control plane and its worker nodes are usually not free. Oracle Cloud documents Always Free compute resources, but region capacity and eligibility can vary; check the billing console and the **Always Free** label when provisioning. Do not assume trial credits make a VM permanently free. Set a budget alert, avoid paid resources, and delete resources you are not using.

You have two ways to get this VM: provision one manually as described below, or use the AWS Terraform example in Section 6.1. Pick one method; do not create a second VM for the same deployment. If you choose Terraform, follow its setup and apply steps, then SSH to that VM and continue with the K3s installation and storage-class checks below.

K3s can run on ARM64 and x86-64. If your VM is ARM64, build/publish an image for that architecture (or multi-architecture) in the workflow. The simple workflow above builds for the GitHub runner's default architecture, usually amd64; for ARM64 add Buildx `platforms: linux/amd64,linux/arm64` and QEMU setup, or select an amd64 VM.

Provision one Ubuntu LTS VM with at least 2 vCPU and 4 GB RAM for a comfortable single-node learning workload, a public IPv4 address, and enough disk for the OS, images, and data. Cloud providers may charge for public IP, block storage, data transfer, or other attached services even when compute is free; check the exact price before creating each resource. Save the VM's IP and SSH in a password manager. Use SSH keys, disable password SSH if possible, and restrict inbound SSH to your own IP. K3s needs inbound API access only if you intentionally administer it remotely; keep the Kubernetes API private and use an SSH tunnel or administer from the VM.

Connect to the Ubuntu VM over SSH and install K3s using the official instructions at [K3s Quick Start](https://docs.k3s.io/quick-start). A basic single-node installation is:

```bash
curl -sfL https://get.k3s.io | sh -
sudo kubectl get nodes
```

K3s includes a local-path storage provisioner on a standard install. The PVC in the sample below uses the cluster's default StorageClass. Verify it with:

```bash
sudo kubectl get storageclass
sudo kubectl get nodes -o wide
```

If the default StorageClass is absent, stop and configure persistent storage before deploying. SQLite data must not live only in the container filesystem.

### 6.1 Provision the VM and network with Terraform (AWS example)

Terraform is Infrastructure as Code: you describe cloud resources in `.tf` files, review the proposed changes with `terraform plan`, and create them with `terraform apply`. This example creates one Ubuntu EC2 VM, a small VPC and public subnet, an internet route, a security group that permits SSH only from your current public IP, and an AWS key-pair entry. K3s and the HireBoat containers are installed/deployed in later steps. The example uses AWS to make each Terraform step concrete; AWS is only one provider, and prices/free-tier eligibility vary by account, region, and date. Check AWS pricing and set a billing alert before applying. A VM, disk, public IPv4, storage, and network traffic may all incur charges.

Do this in a separate private infrastructure repository or in a private `infra/terraform/` folder in your deployment repository. Do not put this code in a public frontend repository. Terraform state records details about your infrastructure; keep it private, back it up securely, and never commit state or cloud credentials.

#### 6.1.1 Install the tools and prepare AWS access

On Windows, install Docker Desktop (including its WSL 2 backend), Git, AWS CLI v2, Terraform CLI, and `kubectl`. Install `k3d` or Minikube too if you want to practise Kubernetes locally before spending money on a cloud VM. Use the official installation links in References. Restart PowerShell after installing tools, then check:

```powershell
docker version
git --version
aws --version
terraform version
kubectl version --client
```

Create an AWS account if you do not already have one, enable multi-factor authentication for the root account, and do not use root credentials for Terraform. Create an IAM identity for your own setup with only the permissions needed to create the resources in this example (VPC, subnet, internet gateway, route table, security group, key pair, and EC2 instance). Do not create an access key for the root account. Configure AWS CLI using the IAM credentials or another AWS-supported short-lived authentication method:

```powershell
aws configure
aws sts get-caller-identity
```

`aws configure` prompts for the access key, secret key, default region, and output format. Enter the secret only at the prompt; never paste it into a `.tf` file, workflow, or chat. Pick an AWS region near you where the chosen instance type is available, and use the same region in Terraform. If the identity check fails, stop and fix AWS authentication before Terraform.

Create a dedicated SSH key pair on your Windows computer. If you already have a suitable personal key, you may use it instead:

```powershell
ssh-keygen -t ed25519 -C "hireboat-deploy" -f "$env:USERPROFILE\.ssh\hireboat_ed25519"
```

Use a passphrase when prompted. Keep `hireboat_ed25519` (no `.pub`) private and never commit or upload it to GitHub. Terraform reads only the `.pub` file; the private key stays on your computer. Restrict SSH in AWS to your current public IP with CIDR `/32` (for example `203.0.113.25/32`), not `0.0.0.0/0`. If your ISP changes your IP, update the Terraform variable and apply the security-group change.

#### 6.1.2 Create the Terraform files

Make a working folder and enter it:

```powershell
mkdir infra\terraform
cd infra\terraform
```

Create `versions.tf`:

```hcl
terraform {
  required_version = ">= 1.6.0"
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.0"
    }
  }
}

provider "aws" {
  region = var.aws_region
}
```

Create `variables.tf` and replace the example region and CIDR with your chosen region and your own current public IP followed by `/32`:

```hcl
variable "aws_region" {
  description = "AWS region in which to create the VM"
  type        = string
  default     = "ap-south-1"
}

variable "admin_cidr" {
  description = "Your public IPv4 address followed by /32; only this address can SSH"
  type        = string
  default     = "203.0.113.25/32"
}

variable "public_key_path" {
  description = "Path to the SSH public key; never point this at the private key"
  type        = string
  default     = "~/.ssh/hireboat_ed25519.pub"
}

variable "instance_type" {
  description = "Choose an available Ubuntu-compatible x86_64 instance size"
  type        = string
  default     = "t3.medium"
}
```

Create `main.tf`:

```hcl
data "aws_ami" "ubuntu" {
  most_recent = true
  owners      = ["099720109477"] # Canonical's AWS account

  filter {
    name   = "name"
    values = ["ubuntu/images/hvm-ssd-gp3/ubuntu-noble-24.04-amd64-server-*"]
  }

  filter {
    name   = "architecture"
    values = ["x86_64"]
  }
}

resource "aws_vpc" "hireboat" {
  cidr_block           = "10.20.0.0/16"
  enable_dns_hostnames = true
  enable_dns_support   = true
  tags = { Name = "hireboat-vpc" }
}

resource "aws_subnet" "public" {
  vpc_id                  = aws_vpc.hireboat.id
  cidr_block              = "10.20.1.0/24"
  map_public_ip_on_launch = true
  tags = { Name = "hireboat-public-subnet" }
}

resource "aws_internet_gateway" "hireboat" {
  vpc_id = aws_vpc.hireboat.id
  tags   = { Name = "hireboat-internet-gateway" }
}

resource "aws_route_table" "public" {
  vpc_id = aws_vpc.hireboat.id
  route {
    cidr_block = "0.0.0.0/0"
    gateway_id = aws_internet_gateway.hireboat.id
  }
  tags = { Name = "hireboat-public-routes" }
}

resource "aws_route_table_association" "public" {
  subnet_id      = aws_subnet.public.id
  route_table_id = aws_route_table.public.id
}

resource "aws_security_group" "hireboat" {
  name        = "hireboat-ssh"
  description = "SSH access from the administrator's current IP only"
  vpc_id      = aws_vpc.hireboat.id

  ingress {
    description = "SSH from my current IP"
    from_port   = 22
    to_port     = 22
    protocol    = "tcp"
    cidr_blocks = [var.admin_cidr]
  }

  egress {
    description = "Allow the VM to download updates and connect outbound"
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }

  tags = { Name = "hireboat-security-group" }
}

resource "aws_key_pair" "hireboat" {
  key_name   = "hireboat-deploy"
  public_key = file(pathexpand(var.public_key_path))
}

resource "aws_instance" "hireboat" {
  ami                         = data.aws_ami.ubuntu.id
  instance_type               = var.instance_type
  subnet_id                   = aws_subnet.public.id
  vpc_security_group_ids      = [aws_security_group.hireboat.id]
  key_name                    = aws_key_pair.hireboat.key_name
  associate_public_ip_address = true

  root_block_device {
    volume_size           = 40
    volume_type           = "gp3"
    encrypted             = true
    delete_on_termination = true
  }

  metadata_options {
    http_tokens = "required"
  }

  tags = { Name = "hireboat-k3s" }
}
```

Create `outputs.tf`:

```hcl
output "vm_public_ip" {
  description = "Public IP used for SSH administration"
  value       = aws_instance.hireboat.public_ip
}

output "ssh_command" {
  description = "SSH command; use your matching private key on your own computer"
  value       = "ssh -i ~/.ssh/hireboat_ed25519 ubuntu@${aws_instance.hireboat.public_ip}"
}
```

Update `.gitignore` in this infrastructure repository (or add these entries to the project `.gitignore`):

```gitignore
.terraform/
*.tfstate
*.tfstate.*
*.tfvars
*.tfplan
crash.log
```

Commit `.terraform.lock.hcl` after `terraform init`; it records the selected provider build for repeatable initialization. Do not commit `terraform.tfstate`, plan files, real `*.tfvars`, cloud credentials, or an SSH private key. For team use, configure a remote encrypted Terraform state backend with access control and state locking instead of sharing local state files.

**Current security note (17 December 2026):** HashiCorp's [HCSEC-2026-64 security update](https://discuss.hashicorp.com/t/hcsec-2026-64-security-update-regarding-hashicorp-ci-systems-updated-december-15-2026/78844/1) describes an investigation into unauthorized activity in its CI systems. The December 15 update says HashiCorp-maintained Terraform providers, including AWS, were verified for release integrity. Follow that bulletin for later updates, download Terraform/provider software only from official sources, commit the lock file, and do not run `terraform init -upgrade` automatically. The lock file pins the provider selected for this project so a later run does not silently select a different provider build.

#### 6.1.3 Validate, review, and create the VM

Run these commands from `infra/terraform/` in PowerShell. Terraform downloads the AWS provider into `.terraform/`; this directory is ignored by Git.

```powershell
terraform fmt
terraform init
terraform validate
terraform plan
```

Read the full plan. It should create the VPC, subnet, internet gateway, route table, SSH-only security group, key-pair registration, and one EC2 instance. Confirm the region, IP allow-list, instance size, disk, and estimated charges in AWS. If Terraform proposes deleting or replacing an unexpected resource, stop and investigate; do not blindly approve. When the plan is understood and you are ready for the cloud charges, create resources:

```powershell
terraform apply
```

Type `yes` only after reviewing the plan Terraform displays. Save the output IP. Connect from PowerShell:

```powershell
ssh -i "$env:USERPROFILE\.ssh\hireboat_ed25519" ubuntu@YOUR_VM_PUBLIC_IP
```

Replace `YOUR_VM_PUBLIC_IP` with the Terraform output. If SSH times out, check the security group source CIDR, VM status, public IP, and that your current IP still matches `admin_cidr`. On successful login, install K3s using the commands in Section 6, then follow the Kubernetes deployment steps. The Terraform security group intentionally does not open public web ports: later, Cloudflare Tunnel makes an outbound connection and Cloudflare Access protects the site.

Keep the Terraform folder and its `.tfstate` safe. To see the resources Terraform manages, run `terraform state list`; to update infrastructure, edit `.tf` files and review/apply a new plan. To remove the AWS resources created by this configuration, first back up any HireBoat data you need and then run `terraform destroy` from this folder. Read the destroy plan carefully and type `yes` only if you intend to remove the VM, network and its disk; destroying the VM deletes its local SQLite data. Terraform cannot restore deleted data.

For a production system, use a remote, encrypted Terraform state backend with locking and CI identity federation (OIDC) rather than storing long-lived AWS keys in GitHub. This beginner guide keeps Terraform execution on your computer and does not grant GitHub Actions permission to create or destroy cloud resources.

## 7. First deployment to Kubernetes

The examples use a namespace called `hireboat`, one PersistentVolumeClaim, and one replica for each container. Create a folder named `k8s/` in the backend repository (or keep these manifests in a separate private deployment repository if you prefer). Change the image placeholders to your actual GHCR image names.

### 7.1 Namespace and data volume

Create `k8s/00-namespace.yaml`:

```yaml
apiVersion: v1
kind: Namespace
metadata:
  name: hireboat
```

Create `k8s/01-data.yaml`:

```yaml
apiVersion: v1
kind: PersistentVolumeClaim
metadata:
  name: hireboat-data
  namespace: hireboat
spec:
  accessModes:
    - ReadWriteOnce
  resources:
    requests:
      storage: 5Gi
```

The storage request is a request, not an instruction to create a paid disk of exactly that size. With K3s local-path storage it uses node disk. Monitor free disk space and back up the volume contents off the VM.

### 7.2 Optional source API keys

Skip this if you don't use optional paid/free-key job sources. On the VM, create a Kubernetes Secret from shell prompts or your password manager; never commit the resulting values to YAML:

```bash
sudo kubectl -n hireboat create secret generic hireboat-config \
  --from-literal=JSEARCH_API_KEY='REPLACE_ME' \
  --from-literal=ADZUNA_APP_ID='REPLACE_ME' \
  --from-literal=ADZUNA_APP_KEY='REPLACE_ME'
```

Avoid shell history exposure: you can create the Secret through an interactive terminal or a secret manager and remove the example keys if unused. Kubernetes Secrets are base64-encoded in the cluster database by default, not automatically encrypted. Restrict cluster access and enable encryption at rest if you store real keys.

### 7.3 Backend Deployment and Service

Create `k8s/02-backend.yaml`:

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: hireboat-backend
  namespace: hireboat
spec:
  replicas: 1
  strategy:
    type: Recreate
  selector:
    matchLabels:
      app: hireboat-backend
  template:
    metadata:
      labels:
        app: hireboat-backend
    spec:
      containers:
        - name: backend
          image: ghcr.io/YOUR_GITHUB_USER/YOUR_BACKEND_REPO:REPLACE_WITH_COMMIT_SHA
          imagePullPolicy: IfNotPresent
          ports:
            - name: http
              containerPort: 8082
          env:
            - name: HOST
              value: "0.0.0.0"
            - name: PORT
              value: "8082"
            - name: DATA_DIR
              value: /data
            - name: TIMEZONE
              value: Asia/Kolkata
            - name: COUNTRY
              value: India
            - name: ENABLE_HIMALAYAS
              value: "true"
            - name: ENABLE_REMOTIVE
              value: "true"
            - name: ENABLE_JOBICY
              value: "true"
            - name: JSEARCH_API_KEY
              valueFrom:
                secretKeyRef:
                  name: hireboat-config
                  key: JSEARCH_API_KEY
                  optional: true
            - name: ADZUNA_APP_ID
              valueFrom:
                secretKeyRef:
                  name: hireboat-config
                  key: ADZUNA_APP_ID
                  optional: true
            - name: ADZUNA_APP_KEY
              valueFrom:
                secretKeyRef:
                  name: hireboat-config
                  key: ADZUNA_APP_KEY
                  optional: true
          volumeMounts:
            - name: data
              mountPath: /data
          readinessProbe:
            httpGet:
              path: /api/health
              port: http
            initialDelaySeconds: 5
            periodSeconds: 15
          livenessProbe:
            httpGet:
              path: /api/health
              port: http
            initialDelaySeconds: 20
            periodSeconds: 30
          resources:
            requests:
              cpu: 100m
              memory: 128Mi
            limits:
              cpu: 1000m
              memory: 768Mi
      volumes:
        - name: data
          persistentVolumeClaim:
            claimName: hireboat-data
---
apiVersion: v1
kind: Service
metadata:
  name: hireboat-backend
  namespace: hireboat
spec:
  type: ClusterIP
  selector:
    app: hireboat-backend
  ports:
    - name: http
      port: 8082
      targetPort: http
```

The app's health endpoint is `GET /api/health`. The `optional: true` environment references allow deployment without creating the Secret. If you add a Secret, it must contain the referenced keys. The sample limits are starting values; watch memory/CPU usage and adjust if needed.

The image runs as UID/GID `65532`. If the PVC is mounted but the backend logs a permission error creating `/data`, initialize volume ownership before the backend starts. Add this `initContainers` section under the Pod template's `spec:` in `02-backend.yaml` (as a sibling of `containers:`):

```yaml
      initContainers:
        - name: prepare-data-permissions
          image: busybox:1.36
          command: ["sh", "-c", "mkdir -p /data && chown -R 65532:65532 /data && chmod 750 /data"]
          securityContext:
            runAsUser: 0
          volumeMounts:
            - name: data
              mountPath: /data
```

This init container runs as root only to set volume ownership; the Go application remains non-root. Pin the BusyBox image to a digest if you later need a reproducible supply chain.

### 7.4 Frontend Deployment and Service

Create `k8s/03-frontend.yaml`:

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: hireboat-frontend
  namespace: hireboat
spec:
  replicas: 1
  selector:
    matchLabels:
      app: hireboat-frontend
  template:
    metadata:
      labels:
        app: hireboat-frontend
    spec:
      containers:
        - name: frontend
          image: ghcr.io/YOUR_GITHUB_USER/YOUR_FRONTEND_REPO:REPLACE_WITH_COMMIT_SHA
          imagePullPolicy: IfNotPresent
          ports:
            - name: http
              containerPort: 8080
          readinessProbe:
            httpGet:
              path: /
              port: http
            initialDelaySeconds: 3
            periodSeconds: 15
          livenessProbe:
            httpGet:
              path: /
              port: http
            initialDelaySeconds: 10
            periodSeconds: 30
          resources:
            requests:
              cpu: 25m
              memory: 32Mi
            limits:
              cpu: 250m
              memory: 128Mi
---
apiVersion: v1
kind: Service
metadata:
  name: hireboat-frontend
  namespace: hireboat
spec:
  type: ClusterIP
  selector:
    app: hireboat-frontend
  ports:
    - name: http
      port: 80
      targetPort: http
```

The Nginx `proxy_pass` uses the backend Service DNS name `hireboat-backend`; both Services live in `hireboat`, so that name resolves.

### 7.5 Apply manifests and verify inside the cluster

From the backend repository directory on your computer, copy the manifest folder to the VM (or run `kubectl` locally only after securely configuring cluster access):

```powershell
scp -r .\k8s YOUR_VM_USER@YOUR_VM_IP:~/hireboat-k8s
```

SSH to the VM and apply:

```bash
cd ~/hireboat-k8s
sudo kubectl apply -f 00-namespace.yaml
sudo kubectl apply -f 01-data.yaml
sudo kubectl apply -f 02-backend.yaml
sudo kubectl apply -f 03-frontend.yaml
sudo kubectl -n hireboat rollout status deployment/hireboat-backend
sudo kubectl -n hireboat rollout status deployment/hireboat-frontend
sudo kubectl -n hireboat get pods,svc,pvc
```

The PVC should show `Bound`, and both pods should show `Running` and `Ready`. If an image is private, pods may show `ImagePullBackOff`: create a read-only `imagePullSecret` for GHCR and reference it with `spec.template.spec.imagePullSecrets`. Do not use a token with package-write permissions on the VM.

Test frontend and API from inside the cluster before adding an external hostname:

```bash
sudo kubectl -n hireboat port-forward service/hireboat-frontend 8080:80
```

Then visit `http://localhost:8080` on the machine running the port-forward. Verify the UI loads and the page can call `/api/health`. Stop port-forward with Ctrl+C. Upload only a test résumé until HTTPS and authentication are configured.

## 8. Publish the site safely using Cloudflare Tunnel + Access

This guide uses Cloudflare Tunnel so the VM does not need an inbound public HTTP/HTTPS port. Cloudflare Tunnel is available on Cloudflare plans; browser-based Access protection requires setting up Cloudflare Zero Trust and a hostname/domain. A custom domain may cost money. Use an account-controlled hostname and an Access policy that permits only your email address. Do not make the app public without authentication.

### 8.1 Protect the origin

- Keep K3s API port `6443` closed to the internet. Use SSH to administer the VM.
- Allow SSH only from your IP where possible.
- Do not create a `NodePort` or `LoadBalancer` for the frontend/backend.
- The only public route should be Cloudflare's Access-protected hostname. The Tunnel connector makes an outbound connection.
- Keep the backend Service as `ClusterIP`; it should not have a public IP.

### 8.2 Create an authenticated tunnel

In Cloudflare Zero Trust:

1. Add/activate your domain in Cloudflare DNS if using a custom domain.
2. Create a Tunnel and choose the cloudflared/Docker or Kubernetes connector instructions.
3. Add a public hostname such as `hireboat.YOUR_DOMAIN` whose service points to `http://hireboat-frontend.hireboat.svc.cluster.local:80`.
4. Create a Cloudflare Access self-hosted application for that hostname.
5. Add an **Allow** policy for your email address (and no broad `Everyone` allow policy). Choose email one-time PIN or an identity provider you control.
6. Save the tunnel token as a Kubernetes Secret in the `hireboat` namespace. Do not commit the token.

For example, on the VM, create the Secret by entering the real token in your terminal without committing it:

```bash
sudo kubectl -n hireboat create secret generic cloudflared-token \
  --from-literal=TUNNEL_TOKEN='PASTE_TOKEN_HERE'
```

Create `k8s/04-cloudflared.yaml`:

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: cloudflared
  namespace: hireboat
spec:
  replicas: 1
  selector:
    matchLabels:
      app: cloudflared
  template:
    metadata:
      labels:
        app: cloudflared
    spec:
      containers:
        - name: cloudflared
          image: cloudflare/cloudflared:latest
          args:
            - tunnel
            - --no-autoupdate
            - run
          env:
            - name: TUNNEL_TOKEN
              valueFrom:
                secretKeyRef:
                  name: cloudflared-token
                  key: TUNNEL_TOKEN
          resources:
            requests:
              cpu: 25m
              memory: 32Mi
            limits:
              cpu: 250m
              memory: 128Mi
```

Apply the connector after creating its Secret:

```bash
sudo kubectl apply -f 04-cloudflared.yaml
sudo kubectl -n hireboat rollout status deployment/cloudflared
sudo kubectl -n hireboat logs deployment/cloudflared --tail=100
```

The Tunnel's public-hostname route in Cloudflare must point to `http://hireboat-frontend.hireboat.svc.cluster.local:80`. Check the current Cloudflare generated connector instructions if Cloudflare changes its token/environment behavior or image guidance. Verify the tunnel is healthy in Cloudflare and that Access prompts for authentication before you enter the app.

If you do not own a domain, you can still practise locally with port-forward. Temporary free tunnel URLs are useful for demos, but do not use a temporary URL as a place to store your real résumé unless Access authentication is enabled and you understand who can reach it.

## 9. Set up automatic deploys after the first successful deploy

Keep the image publishing workflows separate from the deploy credential. A safe beginner setup is:

1. Push a change to the backend `main` branch; Actions builds and publishes `ghcr.io/.../backend:<commit-sha>`.
2. After the image workflow succeeds, update the backend image tag in `k8s/02-backend.yaml` to that exact commit SHA.
3. Push a change to the frontend `main` branch; Actions builds and publishes `ghcr.io/.../frontend:<commit-sha>`.
4. Update the frontend image tag in `k8s/03-frontend.yaml` to that exact SHA.
5. Apply the manifest changes on the VM and wait for Kubernetes rollout success.

To automate steps 2–5, add a **deploy job** to each image workflow that connects to your VM over SSH and runs `kubectl set image` for only that app's Deployment. Save these GitHub Actions secrets in the relevant repository under **Settings → Secrets and variables → Actions**:

- `DEPLOY_HOST`: VM public IP or DNS name
- `DEPLOY_USER`: a dedicated Linux account
- `DEPLOY_SSH_KEY`: private key for that account
- `DEPLOY_KNOWN_HOSTS`: the VM SSH host public key line, verified before saving

The account needs permission to run the specific `kubectl` operations. Do not copy the cluster-admin kubeconfig into GitHub Actions. Prefer a restricted service account/kubeconfig scoped to namespace `hireboat`; if using SSH, restrict the deploy user's SSH access and protect the private key. Add deploy jobs only on pushes to `main`, not on pull requests from untrusted branches. Configure GitHub Environment protection if you want to approve production deploys manually.

Create the dedicated deploy Linux user on the VM and install a kubeconfig for it with access to the `hireboat` namespace. Do not grant that identity more permissions than needed. If you instead use the K3s admin kubeconfig, understand that it grants broad cluster control; protect the SSH key, allow deployment only from protected pushes to `main`, and configure a GitHub Environment approval. Generate/verify the SSH host key fingerprint over a trusted channel before putting the public host-key line in `DEPLOY_KNOWN_HOSTS`; do not blindly trust a key obtained from `ssh-keyscan` over an unverified network.

Add this job under `jobs:` in the backend image workflow (after `build-and-push`). It uses the just-built SHA image and waits for Kubernetes to report a completed rollout:

```yaml
  deploy:
    needs: build-and-push
    if: github.event_name == 'push' && github.ref == 'refs/heads/main'
    runs-on: ubuntu-latest
    environment: production
    steps:
      - name: Configure SSH
        env:
          SSH_KEY: ${{ secrets.DEPLOY_SSH_KEY }}
          SSH_KNOWN_HOSTS: ${{ secrets.DEPLOY_KNOWN_HOSTS }}
        run: |
          install -m 700 -d ~/.ssh
          printf '%s\n' "$SSH_KEY" > ~/.ssh/id_ed25519
          chmod 600 ~/.ssh/id_ed25519
          printf '%s\n' "$SSH_KNOWN_HOSTS" > ~/.ssh/known_hosts
          chmod 600 ~/.ssh/known_hosts

      - name: Roll out backend image
        env:
          DEPLOY_HOST: ${{ secrets.DEPLOY_HOST }}
          DEPLOY_USER: ${{ secrets.DEPLOY_USER }}
          IMAGE: ghcr.io/YOUR_GITHUB_USER/YOUR_BACKEND_REPO:${{ github.sha }}
        run: |
          ssh -i ~/.ssh/id_ed25519 "$DEPLOY_USER@$DEPLOY_HOST" \
            "kubectl -n hireboat set image deployment/hireboat-backend backend=$IMAGE && kubectl -n hireboat rollout status deployment/hireboat-backend --timeout=180s"
```

For the frontend workflow, use the same job but set `IMAGE` to the frontend image and replace the remote command with:

```yaml
          ssh -i ~/.ssh/id_ed25519 "$DEPLOY_USER@$DEPLOY_HOST" \
            "kubectl -n hireboat set image deployment/hireboat-frontend frontend=$IMAGE && kubectl -n hireboat rollout status deployment/hireboat-frontend --timeout=180s"
```

Create the `production` Environment in each repository's **Settings → Environments**. Restrict it to the `main` branch and optionally require your approval. The deploy user must be able to run `kubectl` non-interactively. Protect the repository's `main` branch so unreviewed workflow edits cannot extract deployment secrets. Run deploy jobs only for pushes to `main`, not for pull requests.

Deployment command pattern on the VM (the action substitutes the new SHA):

```bash
sudo kubectl -n hireboat set image deployment/hireboat-backend \
  backend=ghcr.io/YOUR_GITHUB_USER/YOUR_BACKEND_REPO:IMAGE_SHA
sudo kubectl -n hireboat rollout status deployment/hireboat-backend --timeout=180s
```

Frontend counterpart:

```bash
sudo kubectl -n hireboat set image deployment/hireboat-frontend \
  frontend=ghcr.io/YOUR_GITHUB_USER/YOUR_FRONTEND_REPO:IMAGE_SHA
sudo kubectl -n hireboat rollout status deployment/hireboat-frontend --timeout=180s
```

The SSH workflow can be added after the manual rollout works. Start with one deploy process, then use immutable tags and rollout status. Do not silently deploy `latest`: it is harder to know exactly what is running and to roll back.

## 10. Backups, upgrades, and rollback

### Back up application data

The PVC contains `hireboat.db` (and SQLite WAL files) plus uploaded résumé files. Schedule backups to storage outside the VM. Since SQLite uses WAL mode, stop the backend briefly before a simple file copy or use SQLite's online backup mechanism; copying only `hireboat.db` while writes continue can produce an inconsistent backup. Protect backups as sensitive personal information and test restoring one.

Basic maintenance commands:

```bash
sudo kubectl -n hireboat logs deployment/hireboat-backend --tail=100
sudo kubectl -n hireboat describe pod -l app=hireboat-backend
sudo kubectl -n hireboat get pvc
df -h
```

### Roll back an application image

Kubernetes keeps rollout history for the Deployment:

```bash
sudo kubectl -n hireboat rollout history deployment/hireboat-backend
sudo kubectl -n hireboat rollout undo deployment/hireboat-backend
sudo kubectl -n hireboat rollout status deployment/hireboat-backend
```

An app rollback does not reverse database schema changes. Keep backups before deploying backend changes that alter the database.

### Stop or remove cloud resources

Deleting pods does not delete the persistent volume claim. To stop compute charges, stop/delete the VM and check provider storage/IP resources separately. Before deleting a PVC or VM disk, take and verify a backup; deleting the PVC can delete its underlying data depending on the StorageClass reclaim policy.

## 11. Troubleshooting checklist

| Symptom | Check |
|---|---|
| `ImagePullBackOff` | Is the GHCR image name and SHA correct? Is its package public, or is an `imagePullSecret` configured? |
| Backend pod keeps restarting | `kubectl -n hireboat logs deployment/hireboat-backend`; check `HOST=0.0.0.0`, `DATA_DIR=/data`, volume permissions, and SQLite startup errors. |
| Backend Service cannot be reached | `kubectl -n hireboat get endpoints`; check Service selector/port and that the backend pod is Ready. |
| Frontend loads but API fails | Check the Nginx `/api/` proxy target is `hireboat-backend:8082`; check backend health from inside the cluster. |
| Refreshing `/jobs/...` returns 404 | Confirm Nginx `try_files $uri $uri/ /index.html;` is in the active config. |
| Résumé upload returns 413 | Raise Nginx `client_max_body_size`; leave enough headroom above the backend's 10 MB file limit. |
| Data disappeared after redeploy | Confirm `/data` is mounted from the `hireboat-data` PVC and the PVC remains `Bound`. Container filesystems are disposable. |
| `kubectl rollout status` times out | `kubectl -n hireboat describe pod ...` and inspect logs/events. Do not delete the PVC while troubleshooting. |
| Cloudflare returns an error | Check tunnel status, tunnel route service DNS/port, Access policy, and that the connector token Secret is present. |
| Site works but asks no login | Access is not protecting the exact hostname/path, or an allow-all policy exists. Fix this before using real résumé data. |

## 12. Suggested order of execution

1. Keep `.env`, `data/`, database files, résumé files, SSH private keys, and credentials out of Git. If you use two repositories, check each repository root matches Section 1.
2. Push `.github/workflows/ci.yml` and make sure the backend and frontend checks pass on a pull request and on `main`.
3. Add the Dockerfiles and Nginx configuration, then build and run both containers locally with test data.
4. Decide whether to keep one repository or split into two. The GHCR publishing examples in Sections 5.1 and 5.2 assume two repositories; update their Docker build contexts if you keep a monorepo. Verify the expected images and immutable commit-SHA tags exist in GHCR before deploying.
5. Create a local Kubernetes cluster and practise the manifests with dummy data.
6. Choose one VM setup: provision it manually, or use the AWS Terraform example in Section 6.1. Never create duplicate VMs by following both routes.
7. Install K3s, confirm its default persistent StorageClass, then deploy backend + frontend + PVC. Use `kubectl port-forward` to verify the app privately.
8. Configure Cloudflare Tunnel and an Access policy that allows only you.
9. Test sign-in, the app, API, upload/download, and persistence after a pod restart.
10. Set up off-VM backups and verify a restore. Add automated deploy jobs only after manual deployment and rollback both work.

## Cost expectations

GitHub Actions has free usage for public repositories, and public GHCR packages are free under GitHub's current package policy. A private source repo is okay, but private container image limits/authentication differ. Kubernetes itself is open source; **a cloud machine, persistent disk, public IP, domain, and traffic may still cost money**. A local Kubernetes cluster is the only option in this guide that has no cloud-hosting bill. Before creating a cloud VM, check the provider's current India-region pricing, always-free eligibility, quotas, and billing alerts. Avoid managed Kubernetes for this one-node personal project unless your goal is specifically to learn that managed service.

---

## References

- [GitHub Actions billing and usage](https://docs.github.com/en/actions/concepts/billing-and-usage)
- [GitHub Actions workflow syntax and permissions](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax)
- [GitHub Container Registry](https://docs.github.com/en/packages/working-with-a-github-packages-registry/working-with-the-container-registry)
- [HashiCorp Terraform installation](https://developer.hashicorp.com/terraform/install)
- [HashiCorp Terraform AWS getting-started tutorial](https://developer.hashicorp.com/terraform/tutorials/aws-get-started)
- [AWS CLI installation and configuration](https://docs.aws.amazon.com/cli/latest/userguide/getting-started-install.html)
- [AWS EC2 security group rules](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/security-group-rules-reference.html)
- [K3s Quick Start](https://docs.k3s.io/quick-start)
- [K3s requirements and supported architectures](https://docs.k3s.io/installation/requirements)
- [Oracle Always Free resources](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm)
- [Cloudflare Tunnel](https://developers.cloudflare.com/tunnel/)
- [Cloudflare Zero Trust setup](https://developers.cloudflare.com/cloudflare-one/setup/)
