const { expect } = require("chai");
const { ethers } = require("hardhat");

describe("KoynTicket", function () {
  let contract;
  let owner, organizer, buyer, buyer2, other;

  const EVENT_NAME    = "Dixxxtrava Festival";
  const TICKET_PRICE  = ethers.parseEther("0.01");
  const MAX_TICKETS   = 100n;
  const MAX_RESALE    = ethers.parseEther("0.015");
  const ROYALTY_BPS   = 1000n;   // 10%
  const TOKEN_URI     = "ipfs://QmExampleHash/1";
  const PLATFORM_FEE  = 200n;    // 2%

  beforeEach(async function () {
    [owner, organizer, buyer, buyer2, other] = await ethers.getSigners();

    const Factory = await ethers.getContractFactory("KoynTicket");
    // owner.address é a platformWallet nos testes
    contract = await Factory.deploy(owner.address, PLATFORM_FEE);
    await contract.waitForDeployment();
  });

  // ─── Criação de evento ──────────────────────────────────────────────────────

  describe("createEvent", function () {
    it("cria evento e emite EventCreated", async function () {
      await expect(
        contract.connect(organizer).createEvent(
          EVENT_NAME, TICKET_PRICE, MAX_TICKETS, MAX_RESALE, ROYALTY_BPS, organizer.address
        )
      )
        .to.emit(contract, "EventCreated")
        .withArgs(0n, EVENT_NAME, organizer.address);
    });

    it("retorna dados corretos do evento", async function () {
      await contract.connect(organizer).createEvent(
        EVENT_NAME, TICKET_PRICE, MAX_TICKETS, MAX_RESALE, ROYALTY_BPS, organizer.address
      );
      const ev = await contract.getEventInfo(0n);
      expect(ev.name).to.equal(EVENT_NAME);
      expect(ev.ticketPrice).to.equal(TICKET_PRICE);
      expect(ev.maxTickets).to.equal(MAX_TICKETS);
      expect(ev.royaltyBps).to.equal(ROYALTY_BPS);
      expect(ev.organizer).to.equal(organizer.address);
      expect(ev.active).to.be.true;
    });

    it("rejeita royalty acima de 50%", async function () {
      await expect(
        contract.connect(organizer).createEvent(
          EVENT_NAME, TICKET_PRICE, MAX_TICKETS, MAX_RESALE, 6000n, organizer.address
        )
      ).to.be.revertedWith("Royalty maximo: 50%");
    });

    it("rejeita carteira do organizador inválida (zero address)", async function () {
      await expect(
        contract.connect(organizer).createEvent(
          EVENT_NAME, TICKET_PRICE, MAX_TICKETS, MAX_RESALE, ROYALTY_BPS,
          ethers.ZeroAddress
        )
      ).to.be.revertedWith("Carteira do organizador invalida");
    });
  });

  // ─── Compra primária (mint) ─────────────────────────────────────────────────

  describe("mintTicket (RF04 + RF05)", function () {
    beforeEach(async function () {
      await contract.connect(organizer).createEvent(
        EVENT_NAME, TICKET_PRICE, MAX_TICKETS, MAX_RESALE, ROYALTY_BPS, organizer.address
      );
    });

    it("faz mint do NFT e transfere ao comprador", async function () {
      await contract.connect(buyer).mintTicket(0n, TOKEN_URI, { value: TICKET_PRICE });
      expect(await contract.ownerOf(0n)).to.equal(buyer.address);
    });

    it("emite TicketMinted", async function () {
      await expect(
        contract.connect(buyer).mintTicket(0n, TOKEN_URI, { value: TICKET_PRICE })
      )
        .to.emit(contract, "TicketMinted")
        .withArgs(0n, 0n, buyer.address);
    });

    it("incrementa ingressos vendidos", async function () {
      await contract.connect(buyer).mintTicket(0n, TOKEN_URI, { value: TICKET_PRICE });
      const ev = await contract.getEventInfo(0n);
      expect(ev.soldTickets).to.equal(1n);
    });

    it("distribui taxa da plataforma (2%) e repassa o resto ao organizador", async function () {
      const platformBefore  = await ethers.provider.getBalance(owner.address);
      const orgBefore       = await ethers.provider.getBalance(organizer.address);

      await contract.connect(buyer).mintTicket(0n, TOKEN_URI, { value: TICKET_PRICE });

      const platformFee  = (TICKET_PRICE * PLATFORM_FEE) / 10000n;
      const orgReceives  = TICKET_PRICE - platformFee;

      const platformAfter = await ethers.provider.getBalance(owner.address);
      const orgAfter      = await ethers.provider.getBalance(organizer.address);

      expect(platformAfter - platformBefore).to.equal(platformFee);
      expect(orgAfter - orgBefore).to.equal(orgReceives);
    });

    it("rejeita valor insuficiente", async function () {
      await expect(
        contract.connect(buyer).mintTicket(0n, TOKEN_URI, {
          value: ethers.parseEther("0.001"),
        })
      ).to.be.revertedWith("Valor insuficiente");
    });

    it("rejeita evento inativo", async function () {
      await contract.connect(organizer).deactivateEvent(0n);
      await expect(
        contract.connect(buyer).mintTicket(0n, TOKEN_URI, { value: TICKET_PRICE })
      ).to.be.revertedWith("Evento inativo");
    });

    it("rejeita quando esgotado", async function () {
      await contract.connect(organizer).createEvent(
        "Mini Evento", TICKET_PRICE, 1n, 0n, 0n, organizer.address
      );
      await contract.connect(buyer).mintTicket(1n, TOKEN_URI, { value: TICKET_PRICE });
      await expect(
        contract.connect(buyer2).mintTicket(1n, TOKEN_URI, { value: TICKET_PRICE })
      ).to.be.revertedWith("Ingressos esgotados");
    });
  });

  // ─── Revenda (RF06 + RF07) ──────────────────────────────────────────────────

  describe("listForResale + buyResaleTicket (RF06 + RF07)", function () {
    const RESALE_PRICE = ethers.parseEther("0.012");

    beforeEach(async function () {
      await contract.connect(organizer).createEvent(
        EVENT_NAME, TICKET_PRICE, MAX_TICKETS, MAX_RESALE, ROYALTY_BPS, organizer.address
      );
      await contract.connect(buyer).mintTicket(0n, TOKEN_URI, { value: TICKET_PRICE });
    });

    it("lista ingresso para revenda e emite TicketListed", async function () {
      await expect(
        contract.connect(buyer).listForResale(0n, RESALE_PRICE)
      )
        .to.emit(contract, "TicketListed")
        .withArgs(0n, buyer.address, RESALE_PRICE);
    });

    it("rejeita revenda acima do teto", async function () {
      await expect(
        contract.connect(buyer).listForResale(0n, ethers.parseEther("0.02"))
      ).to.be.revertedWith("Preco acima do limite");
    });

    it("compra na revenda: transfere NFT e distribui pagamentos (royalty ao organizador)", async function () {
      await contract.connect(buyer).listForResale(0n, RESALE_PRICE);

      const royalty    = (RESALE_PRICE * ROYALTY_BPS) / 10000n;
      const sellerGets = RESALE_PRICE - royalty;

      const sellerBefore = await ethers.provider.getBalance(buyer.address);
      const orgBefore    = await ethers.provider.getBalance(organizer.address);

      await contract.connect(buyer2).buyResaleTicket(0n, { value: RESALE_PRICE });

      expect(await contract.ownerOf(0n)).to.equal(buyer2.address);

      const sellerAfter = await ethers.provider.getBalance(buyer.address);
      const orgAfter    = await ethers.provider.getBalance(organizer.address);

      expect(sellerAfter - sellerBefore).to.equal(sellerGets);
      expect(orgAfter - orgBefore).to.equal(royalty);
    });

    it("apenas o dono pode listar", async function () {
      await expect(
        contract.connect(other).listForResale(0n, RESALE_PRICE)
      ).to.be.revertedWith("Nao e o dono");
    });

    it("cancela listagem de revenda", async function () {
      await contract.connect(buyer).listForResale(0n, RESALE_PRICE);
      await contract.connect(buyer).cancelResaleListing(0n);
      const listing = await contract.resaleListings(0n);
      expect(listing.active).to.be.false;
    });
  });

  // ─── Bloqueio de transferência direta ──────────────────────────────────────

  describe("bloqueio de transferência direta", function () {
    beforeEach(async function () {
      await contract.connect(organizer).createEvent(
        EVENT_NAME, TICKET_PRICE, MAX_TICKETS, MAX_RESALE, ROYALTY_BPS, organizer.address
      );
      await contract.connect(buyer).mintTicket(0n, TOKEN_URI, { value: TICKET_PRICE });
    });

    it("rejeita transferFrom direto", async function () {
      await expect(
        contract.connect(buyer).transferFrom(buyer.address, other.address, 0n)
      ).to.be.revertedWith("Use buyResaleTicket para transferir ingressos");
    });

    it("rejeita safeTransferFrom direto", async function () {
      await expect(
        contract.connect(buyer)["safeTransferFrom(address,address,uint256,bytes)"](
          buyer.address, other.address, 0n, "0x"
        )
      ).to.be.revertedWith("Use buyResaleTicket para transferir ingressos");
    });
  });

  // ─── Taxa da plataforma ─────────────────────────────────────────────────────

  describe("administração da plataforma (onlyOwner)", function () {
    it("owner pode atualizar a taxa", async function () {
      await expect(contract.connect(owner).setPlatformFee(300n))
        .to.emit(contract, "PlatformFeeUpdated")
        .withArgs(300n);
      expect(await contract.platformFeeBps()).to.equal(300n);
    });

    it("não-owner não pode atualizar a taxa", async function () {
      await expect(
        contract.connect(other).setPlatformFee(300n)
      ).to.be.revertedWithCustomError(contract, "OwnableUnauthorizedAccount");
    });

    it("rejeita taxa acima de 10%", async function () {
      await expect(
        contract.connect(owner).setPlatformFee(1500n)
      ).to.be.revertedWith("Taxa maxima da plataforma: 10%");
    });
  });

});
