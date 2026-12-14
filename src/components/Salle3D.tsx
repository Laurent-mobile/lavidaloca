'use client';

import { Canvas } from '@react-three/fiber';
import { OrbitControls, Text, Box, Plane } from '@react-three/drei';
import { useMemo } from 'react';


interface RestaurantTable {
  id: string;
  number: string;
  capacity: number;
  zone_id: string;
  status: string;
  // ✅ On accepte n'importe quel objet qui a au moins name (et color optionnel)
  restaurant_zones?: { name?: string; color?: string } | null;
}

interface Props {
  tables: RestaurantTable[];
  onSelectTable?: (table: RestaurantTable) => void;
}

const STATUS_COLORS: Record<string, string> = {
  AVAILABLE: '#10b981', // vert
  OCCUPIED: '#ef4444',  // rouge
  RESERVED: '#f59e0b',  // ambre
  DIRTY: '#f97316',     // orange
  OUT_OF_ORDER: '#64748b', // gris
};

export default function Salle3D({ tables, onSelectTable }: Props) {
  // Grouper les tables par zone pour les positionner
  const tablesByZone = useMemo(() => {
    const map: Record<string, RestaurantTable[]> = {};
    tables.forEach(t => {
      const zone = t.restaurant_zones?.name || 'Autre';
      if (!map[zone]) map[zone] = [];
      map[zone].push(t);
    });
    return map;
  }, [tables]);

  const zones = Object.keys(tablesByZone);
  const zoneSpacing = 8; // distance entre les zones

  return (
    <div className="w-full h-[600px] bg-slate-900 rounded-xl overflow-hidden">
      <Canvas camera={{ position: [0, 20, 25], fov: 50 }}>
        {/* Lumières */}
        <ambientLight intensity={0.6} />
        <directionalLight position={[10, 15, 5]} intensity={1} castShadow />
        <pointLight position={[-10, 10, -10]} intensity={0.4} />

        {/* Sol */}
        <Plane args={[100, 100]} rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.01, 0]} receiveShadow>
          <meshStandardMaterial color="#1e293b" />
        </Plane>

        {/* Rendu de chaque zone */}
        {zones.map((zoneName, zoneIndex) => {
          const zoneTables = tablesByZone[zoneName];
          const zoneX = (zoneIndex - (zones.length - 1) / 2) * zoneSpacing;
          const cols = Math.ceil(Math.sqrt(zoneTables.length));
          const rows = Math.ceil(zoneTables.length / cols);
          const cellSize = 3;

          return (
            <group key={zoneName} position={[zoneX, 0, 0]}>
              {/* Titre de la zone */}
              <Text
                position={[0, 0.5, -rows * cellSize / 2 - 2]}
                fontSize={0.8}
                color="#94a3b8"
                anchorX="center"
                anchorY="middle"
              >
                {zoneName}
              </Text>

              {/* Tables de la zone */}
              {zoneTables.map((table, idx) => {
                const col = idx % cols;
                const row = Math.floor(idx / cols);
                const x = (col - (cols - 1) / 2) * cellSize;
                const z = (row - (rows - 1) / 2) * cellSize;
                const color = STATUS_COLORS[table.status] || '#64748b';

                return (
                  <group key={table.id} position={[x, 0, z]}>
                    {/* Pied de la table */}
                    <mesh position={[0, 0.5, 0]} castShadow>
                      <cylinderGeometry args={[0.15, 0.15, 1]} />
                      <meshStandardMaterial color="#475569" />
                    </mesh>

                    {/* Plateau de la table */}
                    <mesh
                      position={[0, 1, 0]}
                      castShadow
                      onClick={() => onSelectTable?.(table)}
                      onPointerOver={(e) => {
                        e.stopPropagation();
                        document.body.style.cursor = 'pointer';
                      }}
                      onPointerOut={() => {
                        document.body.style.cursor = 'default';
                      }}
                    >
                      <cylinderGeometry args={[1, 1, 0.15, 32]} />
                      <meshStandardMaterial color={color} />
                    </mesh>

                    {/* Numéro de la table */}
                    <Text
                      position={[0, 1.3, 0]}
                      fontSize={0.6}
                      color="#ffffff"
                      anchorX="center"
                      anchorY="middle"
                    >
                      {table.number}
                    </Text>

                    {/* Capacité */}
                    <Text
                      position={[0, 0.9, 1.3]}
                      fontSize={0.25}
                      color="#cbd5e1"
                      anchorX="center"
                      anchorY="middle"
                    >
                      {table.capacity} places
                    </Text>
                  </group>
                );
              })}
            </group>
          );
        })}

        {/* Contrôles de caméra */}
        <OrbitControls
          enableDamping
          dampingFactor={0.1}
          minDistance={5}
          maxDistance={60}
          maxPolarAngle={Math.PI / 2.2}
        />
      </Canvas>
    </div>
  );
}

