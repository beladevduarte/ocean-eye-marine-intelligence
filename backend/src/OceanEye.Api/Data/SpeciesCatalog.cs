using OceanEye.Api.Domain;

namespace OceanEye.Api.Data;

/// <summary>
/// Espécies acompanhadas pelo Ocean Eye. AphiaID conferido no WoRMS via API do OBIS;
/// status da IUCN é a avaliação global, com o ano indicado em cada ficha.
/// </summary>
public static class SpeciesCatalog
{
    public static IReadOnlyList<Species> All { get; } =
    [
        new()
        {
            ScientificName = "Megaptera novaeangliae", AphiaId = 137092,
            CommonName = "Baleia-jubarte", CommonNameEn = "Humpback whale",
            Group = SpeciesGroup.Whale, Status = ConservationStatus.LeastConcern, StatusAssessmentYear = 2018,
            MaxLengthMeters = 16, Habitat = "Plataforma continental e águas oceânicas; reprodução no Banco dos Abrolhos",
            Description = "Migra das águas antárticas até a costa brasileira entre julho e novembro para reproduzir. Os machos produzem cantos complexos que podem ser captados por hidrofones a quilômetros de distância."
        },
        new()
        {
            ScientificName = "Eubalaena australis", AphiaId = 220222,
            CommonName = "Baleia-franca-austral", CommonNameEn = "Southern right whale",
            Group = SpeciesGroup.Whale, Status = ConservationStatus.LeastConcern, StatusAssessmentYear = 2018,
            MaxLengthMeters = 17, Habitat = "Águas costeiras rasas; berçário no litoral de Santa Catarina",
            Description = "Chega muito perto da praia para ter os filhotes. Quase foi extinta pela caça e ainda se recupera no Atlântico Sul."
        },
        new()
        {
            ScientificName = "Physeter macrocephalus", AphiaId = 137119,
            CommonName = "Cachalote", CommonNameEn = "Sperm whale",
            Group = SpeciesGroup.Whale, Status = ConservationStatus.Vulnerable, StatusAssessmentYear = 2019,
            MaxLengthMeters = 20, Habitat = "Águas profundas, talude continental e cânions submarinos",
            Description = "Maior predador com dentes do planeta. Mergulha a mais de 1.000 metros atrás de lulas e se orienta por cliques de ecolocalização."
        },
        new()
        {
            ScientificName = "Orcinus orca", AphiaId = 137102,
            CommonName = "Orca", CommonNameEn = "Killer whale",
            Group = SpeciesGroup.Dolphin, Status = ConservationStatus.DataDeficient, StatusAssessmentYear = 2017,
            MaxLengthMeters = 9.8, Habitat = "Todos os oceanos; avistamentos esporádicos na costa sul e sudeste",
            Description = "O maior membro da família dos golfinhos. Vive em grupos familiares estáveis com dialetos vocais próprios."
        },
        new()
        {
            ScientificName = "Tursiops truncatus", AphiaId = 137111,
            CommonName = "Golfinho-nariz-de-garrafa", CommonNameEn = "Common bottlenose dolphin",
            Group = SpeciesGroup.Dolphin, Status = ConservationStatus.LeastConcern, StatusAssessmentYear = 2019,
            MaxLengthMeters = 4, Habitat = "Costeiro e oceânico; populações residentes em estuários do sul",
            Description = "Em Laguna (SC), parte da população coopera com pescadores artesanais na pesca da tainha, um comportamento estudado há décadas."
        },
        new()
        {
            ScientificName = "Sotalia guianensis", AphiaId = 344009,
            CommonName = "Boto-cinza", CommonNameEn = "Guiana dolphin",
            Group = SpeciesGroup.Dolphin, Status = ConservationStatus.NearThreatened, StatusAssessmentYear = 2018,
            MaxLengthMeters = 2.2, Habitat = "Baías e estuários, do Caribe a Santa Catarina",
            Description = "Símbolo do Rio de Janeiro e residente da Baía de Sepetiba e da Baía de Guanabara, onde sofre com poluição, tráfego de barcos e redes de pesca."
        },
        new()
        {
            ScientificName = "Pontoporia blainvillei", AphiaId = 254964,
            CommonName = "Toninha", CommonNameEn = "Franciscana",
            Group = SpeciesGroup.Dolphin, Status = ConservationStatus.Vulnerable, StatusAssessmentYear = 2017,
            MaxLengthMeters = 1.8, Habitat = "Águas costeiras rasas do Espírito Santo à Argentina",
            Description = "O cetáceo mais ameaçado do Atlântico Sul Ocidental. A captura acidental em redes de emalhe é a principal causa de morte."
        },
        new()
        {
            ScientificName = "Trichechus manatus", AphiaId = 159509,
            CommonName = "Peixe-boi-marinho", CommonNameEn = "West Indian manatee",
            Group = SpeciesGroup.Sirenian, Status = ConservationStatus.Vulnerable, StatusAssessmentYear = 2008,
            MaxLengthMeters = 4, Habitat = "Estuários e recifes rasos do Nordeste",
            Description = "Mamífero aquático mais ameaçado do Brasil. Filhotes encalhados são resgatados e reintroduzidos por programas de conservação no Nordeste."
        },
        new()
        {
            ScientificName = "Rhincodon typus", AphiaId = 105847,
            CommonName = "Tubarão-baleia", CommonNameEn = "Whale shark",
            Group = SpeciesGroup.Shark, Status = ConservationStatus.Endangered, StatusAssessmentYear = 2016,
            MaxLengthMeters = 18, Habitat = "Águas tropicais; avistado em Fernando de Noronha e São Pedro e São Paulo",
            Description = "O maior peixe do mundo se alimenta de plâncton filtrando a água. Cada indivíduo tem um padrão de pintas único, usado para fotoidentificação."
        },
        new()
        {
            ScientificName = "Sphyrna lewini", AphiaId = 105816,
            CommonName = "Tubarão-martelo-recortado", CommonNameEn = "Scalloped hammerhead",
            Group = SpeciesGroup.Shark, Status = ConservationStatus.CriticallyEndangered, StatusAssessmentYear = 2019,
            MaxLengthMeters = 4.3, Habitat = "Costeiro e oceânico; berçários em áreas rasas do Sul e Sudeste",
            Description = "Forma grandes cardumes perto de montes submarinos. A pesca de filhotes em áreas de berçário reduziu drasticamente as populações."
        },
        new()
        {
            ScientificName = "Mobula birostris", AphiaId = 1026118,
            CommonName = "Raia-manta-oceânica", CommonNameEn = "Giant oceanic manta ray",
            Group = SpeciesGroup.Ray, Status = ConservationStatus.Endangered, StatusAssessmentYear = 2019,
            MaxLengthMeters = 7, Habitat = "Águas oceânicas e costões; agregações no litoral de São Paulo no inverno",
            Description = "Pode passar de 7 metros de envergadura. Tem o maior cérebro em relação ao corpo entre os peixes."
        },
        new()
        {
            ScientificName = "Chelonia mydas", AphiaId = 137206,
            CommonName = "Tartaruga-verde", CommonNameEn = "Green turtle",
            Group = SpeciesGroup.SeaTurtle, Status = ConservationStatus.LeastConcern, StatusAssessmentYear = 2025,
            MaxLengthMeters = 1.5, Habitat = "Costões e bancos de algas; desova na Ilha da Trindade e em Atol das Rocas",
            Description = "Herbívora quando adulta. Foi reclassificada para Pouco Preocupante em 2025 graças a décadas de proteção de praias de desova, mas ainda é vulnerável à ingestão de plástico."
        },
        new()
        {
            ScientificName = "Caretta caretta", AphiaId = 137205,
            CommonName = "Tartaruga-cabeçuda", CommonNameEn = "Loggerhead turtle",
            Group = SpeciesGroup.SeaTurtle, Status = ConservationStatus.Vulnerable, StatusAssessmentYear = 2015,
            MaxLengthMeters = 1.1, Habitat = "Desova no litoral norte da Bahia, Sergipe e Espírito Santo",
            Description = "Tem mandíbulas fortes para quebrar conchas de moluscos e caranguejos. É uma das espécies mais capturadas acidentalmente pelo espinhel."
        },
        new()
        {
            ScientificName = "Dermochelys coriacea", AphiaId = 137209,
            CommonName = "Tartaruga-de-couro", CommonNameEn = "Leatherback turtle",
            Group = SpeciesGroup.SeaTurtle, Status = ConservationStatus.Vulnerable, StatusAssessmentYear = 2013,
            MaxLengthMeters = 2.2, Habitat = "Oceânica; única área regular de desova no Brasil fica no Espírito Santo",
            Description = "A maior tartaruga do mundo não tem casco rígido. Mergulha a mais de 1.000 metros e se alimenta quase só de águas-vivas."
        },
        new()
        {
            ScientificName = "Eretmochelys imbricata", AphiaId = 137207,
            CommonName = "Tartaruga-de-pente", CommonNameEn = "Hawksbill turtle",
            Group = SpeciesGroup.SeaTurtle, Status = ConservationStatus.CriticallyEndangered, StatusAssessmentYear = 2008,
            MaxLengthMeters = 1.1, Habitat = "Recifes de coral; desova no litoral norte da Bahia e no Rio Grande do Norte",
            Description = "Alimenta-se de esponjas nos recifes. O casco foi explorado por séculos para fabricar objetos de 'tartaruga'."
        },
        new()
        {
            ScientificName = "Epinephelus itajara", AphiaId = 159353,
            CommonName = "Mero", CommonNameEn = "Atlantic goliath grouper",
            Group = SpeciesGroup.Fish, Status = ConservationStatus.Vulnerable, StatusAssessmentYear = 2018,
            MaxLengthMeters = 2.5, Habitat = "Manguezais na fase jovem; naufrágios e recifes quando adulto",
            Description = "Pode passar de 400 kg e viver mais de 35 anos. Sua pesca é proibida no Brasil desde 2002."
        },
        new()
        {
            ScientificName = "Spheniscus magellanicus", AphiaId = 225782,
            CommonName = "Pinguim-de-magalhães", CommonNameEn = "Magellanic penguin",
            Group = SpeciesGroup.Seabird, Status = ConservationStatus.LeastConcern, StatusAssessmentYear = 2020,
            MaxLengthMeters = 0.76, Habitat = "Reproduz na Patagônia; jovens chegam ao litoral brasileiro no inverno",
            Description = "Segue as correntes frias rumo ao norte durante o inverno. Muitos jovens chegam debilitados às praias do Sul e Sudeste."
        }
    ];
}
