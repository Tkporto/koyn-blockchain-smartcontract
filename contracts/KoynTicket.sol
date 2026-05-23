// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import "@openzeppelin/contracts/token/ERC721/extensions/ERC721URIStorage.sol";
import "@openzeppelin/contracts/access/Ownable.sol";
import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

contract KoynTicket is ERC721URIStorage, Ownable, ReentrancyGuard {

    // ─── Estruturas ────────────────────────────────────────────────────────────

    struct Event {
        string  name;
        uint256 ticketPrice;      // preço original em wei
        uint256 maxTickets;       // capacidade máxima
        uint256 soldTickets;      // ingressos vendidos
        uint256 maxResalePrice;   // teto de revenda em wei (0 = sem limite)
        uint256 royaltyBps;       // royalty do organizador na revenda (ex: 1000 = 10%)
        address organizer;        // carteira que recebe royalties e pode validar
        bool    active;           // evento aberto para vendas
    }

    struct ResaleListing {
        address seller;
        uint256 price;
        bool    active;
    }

    // ─── Estado ────────────────────────────────────────────────────────────────

    uint256 private _nextTokenId;
    uint256 private _nextEventId;

    mapping(uint256 => Event)          public events;
    mapping(uint256 => uint256)        public ticketEvent;   // tokenId → eventId
    mapping(uint256 => ResaleListing)  public resaleListings;

    // ─── Eventos (logs on-chain) ───────────────────────────────────────────────

    event EventCreated(uint256 indexed eventId, string name, address organizer);
    event TicketMinted(uint256 indexed tokenId, uint256 indexed eventId, address buyer);
    event TicketListed(uint256 indexed tokenId, address seller, uint256 price);
    event TicketSold(uint256 indexed tokenId, address from, address to, uint256 price);

    // ─── Construtor ────────────────────────────────────────────────────────────

    constructor() ERC721("KoynTicket", "KOYN") Ownable(msg.sender) {}

    // ─── Funções do organizador ────────────────────────────────────────────────

    /**
     * @notice Cria um novo evento. Qualquer endereço pode ser organizador.
     * @param name           Nome do evento
     * @param ticketPrice    Preço em wei por ingresso
     * @param maxTickets     Capacidade máxima
     * @param maxResalePrice Teto de revenda em wei (0 = sem limite)
     * @param royaltyBps     Percentual de royalty em basis points (1000 = 10%)
     */
    function createEvent(
        string  memory name,
        uint256 ticketPrice,
        uint256 maxTickets,
        uint256 maxResalePrice,
        uint256 royaltyBps
    ) external returns (uint256) {
        require(bytes(name).length > 0,   "Nome invalido");
        require(maxTickets > 0,           "Capacidade invalida");
        require(royaltyBps <= 5000,       "Royalty maximo: 50%");

        uint256 eventId = _nextEventId++;
        events[eventId] = Event({
            name:           name,
            ticketPrice:    ticketPrice,
            maxTickets:     maxTickets,
            soldTickets:    0,
            maxResalePrice: maxResalePrice,
            royaltyBps:     royaltyBps,
            organizer:      msg.sender,
            active:         true
        });

        emit EventCreated(eventId, name, msg.sender);
        return eventId;
    }

    /**
     * @notice Encerra as vendas de um evento.
     */
    function deactivateEvent(uint256 eventId) external {
        require(events[eventId].organizer == msg.sender, "Apenas o organizador");
        events[eventId].active = false;
    }

    // ─── Compra primária ───────────────────────────────────────────────────────

    /**
     * @notice Compra um ingresso e faz o mint do NFT ERC-721 direto para o comprador.
     * @param eventId  ID do evento
     * @param tokenURI URI dos metadados do ingresso (IPFS ou JSON off-chain)
     */
    function mintTicket(uint256 eventId, string memory tokenURI)
        external
        payable
        nonReentrant
        returns (uint256)
    {
        Event storage ev = events[eventId];
        require(ev.active,                        "Evento inativo");
        require(ev.soldTickets < ev.maxTickets,   "Ingressos esgotados");
        require(msg.value >= ev.ticketPrice,      "Valor insuficiente");

        uint256 tokenId = _nextTokenId++;
        ev.soldTickets++;

        _safeMint(msg.sender, tokenId);
        _setTokenURI(tokenId, tokenURI);
        ticketEvent[tokenId] = eventId;

        // Repassa o pagamento ao organizador
        (bool sent, ) = ev.organizer.call{value: msg.value}("");
        require(sent, "Pagamento falhou");

        emit TicketMinted(tokenId, eventId, msg.sender);
        return tokenId;
    }

    // ─── Mercado de revenda ────────────────────────────────────────────────────

    /**
     * @notice Coloca o ingresso à venda no mercado de revenda.
     * @param tokenId ID do token
     * @param price   Preço de revenda em wei
     */
    function listForResale(uint256 tokenId, uint256 price) external {
        require(ownerOf(tokenId) == msg.sender, "Nao e o dono");

        uint256 eventId = ticketEvent[tokenId];
        Event storage ev = events[eventId];

        if (ev.maxResalePrice > 0) {
            require(price <= ev.maxResalePrice, "Preco acima do limite");
        }

        resaleListings[tokenId] = ResaleListing({
            seller: msg.sender,
            price:  price,
            active: true
        });

        emit TicketListed(tokenId, msg.sender, price);
    }

    /**
     * @notice Cancela a listagem de revenda.
     */
    function cancelResaleListing(uint256 tokenId) external {
        require(resaleListings[tokenId].seller == msg.sender, "Nao e o vendedor");
        resaleListings[tokenId].active = false;
    }

    /**
     * @notice Compra um ingresso no mercado de revenda.
     *         Royalty vai automaticamente ao organizador do evento.
     * @param tokenId ID do token a comprar
     */
    function buyResaleTicket(uint256 tokenId)
        external
        payable
        nonReentrant
    {
        ResaleListing storage listing = resaleListings[tokenId];
        require(listing.active,               "Nao esta a venda");
        require(msg.value >= listing.price,   "Valor insuficiente");

        uint256 eventId  = ticketEvent[tokenId];
        Event storage ev = events[eventId];

        address seller   = listing.seller;
        uint256 salePrice = listing.price;

        listing.active = false;

        // Calcula royalty
        uint256 royalty    = (salePrice * ev.royaltyBps) / 10000;
        uint256 sellerPays = salePrice - royalty;

        // Transfere o NFT
        _transfer(seller, msg.sender, tokenId);

        // Paga o vendedor
        (bool sentSeller, ) = seller.call{value: sellerPays}("");
        require(sentSeller, "Pagamento ao vendedor falhou");

        // Paga o royalty ao organizador
        if (royalty > 0) {
            (bool sentOrg, ) = ev.organizer.call{value: royalty}("");
            require(sentOrg, "Pagamento do royalty falhou");
        }

        // Devolve troco se enviou a mais
        uint256 excess = msg.value - salePrice;
        if (excess > 0) {
            (bool refund, ) = msg.sender.call{value: excess}("");
            require(refund, "Devolucao do troco falhou");
        }

        emit TicketSold(tokenId, seller, msg.sender, salePrice);
    }

    // ─── Validação na entrada do evento ───────────────────────────────────────

    // ─── Bloqueio de transferências diretas ───────────────────────────────────
    //
    // Impede que alguém transfira o NFT fora do contrato (ex: direto pelo
    // MetaMask ou OpenSea), contornando o teto de preço e o royalty.
    // A única forma de mover o ingresso é via buyResaleTicket.

    function transferFrom(address, address, uint256) public pure override(ERC721, IERC721) {
        revert("Use buyResaleTicket para transferir ingressos");
    }

    function safeTransferFrom(address, address, uint256, bytes memory) public pure override(ERC721, IERC721) {
        revert("Use buyResaleTicket para transferir ingressos");
    }

    // ─── Consultas ────────────────────────────────────────────────────────────

    function getEventInfo(uint256 eventId) external view returns (Event memory) {
        return events[eventId];
    }

    function isTicketValid(uint256 tokenId) external view returns (bool) {
        return _ownerOf(tokenId) != address(0);
    }

    function totalEvents() external view returns (uint256) {
        return _nextEventId;
    }

    function totalTickets() external view returns (uint256) {
        return _nextTokenId;
    }
}
