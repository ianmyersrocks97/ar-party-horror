import { z } from "zod";
export declare const PartyIdSchema: z.ZodString;
export type PartyId = z.infer<typeof PartyIdSchema>;
export declare const PlayerIdSchema: z.ZodString;
export type PlayerId = z.infer<typeof PlayerIdSchema>;
export declare const PlayerTokenSchema: z.ZodString;
export type PlayerToken = z.infer<typeof PlayerTokenSchema>;
export declare const PlayerSchema: z.ZodObject<{
    id: z.ZodString;
    name: z.ZodString;
    isHost: z.ZodBoolean;
    joinedAt: z.ZodNumber;
    frontCameraOptIn: z.ZodDefault<z.ZodBoolean>;
    token: z.ZodOptional<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    id: string;
    name: string;
    isHost: boolean;
    joinedAt: number;
    frontCameraOptIn: boolean;
    token?: string | undefined;
}, {
    id: string;
    name: string;
    isHost: boolean;
    joinedAt: number;
    frontCameraOptIn?: boolean | undefined;
    token?: string | undefined;
}>;
export type Player = z.infer<typeof PlayerSchema>;
export declare const PublicPlayerSchema: z.ZodObject<Omit<{
    id: z.ZodString;
    name: z.ZodString;
    isHost: z.ZodBoolean;
    joinedAt: z.ZodNumber;
    frontCameraOptIn: z.ZodDefault<z.ZodBoolean>;
    token: z.ZodOptional<z.ZodString>;
}, "frontCameraOptIn" | "token">, "strip", z.ZodTypeAny, {
    id: string;
    name: string;
    isHost: boolean;
    joinedAt: number;
}, {
    id: string;
    name: string;
    isHost: boolean;
    joinedAt: number;
}>;
export type PublicPlayer = z.infer<typeof PublicPlayerSchema>;
export declare const AnchorSchema: z.ZodObject<{
    id: z.ZodString;
    type: z.ZodEnum<["door", "window", "mirror", "vent", "corner"]>;
    name: z.ZodString;
    position: z.ZodObject<{
        x: z.ZodNumber;
        y: z.ZodNumber;
        z: z.ZodNumber;
    }, "strip", z.ZodTypeAny, {
        x: number;
        y: number;
        z: number;
    }, {
        x: number;
        y: number;
        z: number;
    }>;
    rotation: z.ZodObject<{
        x: z.ZodNumber;
        y: z.ZodNumber;
        z: z.ZodNumber;
        w: z.ZodNumber;
    }, "strip", z.ZodTypeAny, {
        x: number;
        y: number;
        z: number;
        w: number;
    }, {
        x: number;
        y: number;
        z: number;
        w: number;
    }>;
    scale: z.ZodDefault<z.ZodObject<{
        x: z.ZodNumber;
        y: z.ZodNumber;
        z: z.ZodNumber;
    }, "strip", z.ZodTypeAny, {
        x: number;
        y: number;
        z: number;
    }, {
        x: number;
        y: number;
        z: number;
    }>>;
    trackableId: z.ZodOptional<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    type: "door" | "window" | "mirror" | "vent" | "corner";
    id: string;
    name: string;
    position: {
        x: number;
        y: number;
        z: number;
    };
    rotation: {
        x: number;
        y: number;
        z: number;
        w: number;
    };
    scale: {
        x: number;
        y: number;
        z: number;
    };
    trackableId?: string | undefined;
}, {
    type: "door" | "window" | "mirror" | "vent" | "corner";
    id: string;
    name: string;
    position: {
        x: number;
        y: number;
        z: number;
    };
    rotation: {
        x: number;
        y: number;
        z: number;
        w: number;
    };
    scale?: {
        x: number;
        y: number;
        z: number;
    } | undefined;
    trackableId?: string | undefined;
}>;
export type Anchor = z.infer<typeof AnchorSchema>;
export declare const AnchorMapSchema: z.ZodObject<{
    version: z.ZodNumber;
    anchors: z.ZodArray<z.ZodObject<{
        id: z.ZodString;
        type: z.ZodEnum<["door", "window", "mirror", "vent", "corner"]>;
        name: z.ZodString;
        position: z.ZodObject<{
            x: z.ZodNumber;
            y: z.ZodNumber;
            z: z.ZodNumber;
        }, "strip", z.ZodTypeAny, {
            x: number;
            y: number;
            z: number;
        }, {
            x: number;
            y: number;
            z: number;
        }>;
        rotation: z.ZodObject<{
            x: z.ZodNumber;
            y: z.ZodNumber;
            z: z.ZodNumber;
            w: z.ZodNumber;
        }, "strip", z.ZodTypeAny, {
            x: number;
            y: number;
            z: number;
            w: number;
        }, {
            x: number;
            y: number;
            z: number;
            w: number;
        }>;
        scale: z.ZodDefault<z.ZodObject<{
            x: z.ZodNumber;
            y: z.ZodNumber;
            z: z.ZodNumber;
        }, "strip", z.ZodTypeAny, {
            x: number;
            y: number;
            z: number;
        }, {
            x: number;
            y: number;
            z: number;
        }>>;
        trackableId: z.ZodOptional<z.ZodString>;
    }, "strip", z.ZodTypeAny, {
        type: "door" | "window" | "mirror" | "vent" | "corner";
        id: string;
        name: string;
        position: {
            x: number;
            y: number;
            z: number;
        };
        rotation: {
            x: number;
            y: number;
            z: number;
            w: number;
        };
        scale: {
            x: number;
            y: number;
            z: number;
        };
        trackableId?: string | undefined;
    }, {
        type: "door" | "window" | "mirror" | "vent" | "corner";
        id: string;
        name: string;
        position: {
            x: number;
            y: number;
            z: number;
        };
        rotation: {
            x: number;
            y: number;
            z: number;
            w: number;
        };
        scale?: {
            x: number;
            y: number;
            z: number;
        } | undefined;
        trackableId?: string | undefined;
    }>, "many">;
    roomDimensions: z.ZodOptional<z.ZodObject<{
        width: z.ZodNumber;
        height: z.ZodNumber;
        depth: z.ZodNumber;
    }, "strip", z.ZodTypeAny, {
        width: number;
        height: number;
        depth: number;
    }, {
        width: number;
        height: number;
        depth: number;
    }>>;
}, "strip", z.ZodTypeAny, {
    version: number;
    anchors: {
        type: "door" | "window" | "mirror" | "vent" | "corner";
        id: string;
        name: string;
        position: {
            x: number;
            y: number;
            z: number;
        };
        rotation: {
            x: number;
            y: number;
            z: number;
            w: number;
        };
        scale: {
            x: number;
            y: number;
            z: number;
        };
        trackableId?: string | undefined;
    }[];
    roomDimensions?: {
        width: number;
        height: number;
        depth: number;
    } | undefined;
}, {
    version: number;
    anchors: {
        type: "door" | "window" | "mirror" | "vent" | "corner";
        id: string;
        name: string;
        position: {
            x: number;
            y: number;
            z: number;
        };
        rotation: {
            x: number;
            y: number;
            z: number;
            w: number;
        };
        scale?: {
            x: number;
            y: number;
            z: number;
        } | undefined;
        trackableId?: string | undefined;
    }[];
    roomDimensions?: {
        width: number;
        height: number;
        depth: number;
    } | undefined;
}>;
export type AnchorMap = z.infer<typeof AnchorMapSchema>;
export declare const RoomSchema: z.ZodObject<{
    id: z.ZodString;
    hostId: z.ZodString;
    players: z.ZodArray<z.ZodObject<{
        id: z.ZodString;
        name: z.ZodString;
        isHost: z.ZodBoolean;
        joinedAt: z.ZodNumber;
        frontCameraOptIn: z.ZodDefault<z.ZodBoolean>;
        token: z.ZodOptional<z.ZodString>;
    }, "strip", z.ZodTypeAny, {
        id: string;
        name: string;
        isHost: boolean;
        joinedAt: number;
        frontCameraOptIn: boolean;
        token?: string | undefined;
    }, {
        id: string;
        name: string;
        isHost: boolean;
        joinedAt: number;
        frontCameraOptIn?: boolean | undefined;
        token?: string | undefined;
    }>, "many">;
    phase: z.ZodEnum<["lobby", "scan", "play", "ended"]>;
    createdAt: z.ZodNumber;
    anchorMapVersion: z.ZodDefault<z.ZodNumber>;
    anchorMap: z.ZodOptional<z.ZodObject<{
        version: z.ZodNumber;
        anchors: z.ZodArray<z.ZodObject<{
            id: z.ZodString;
            type: z.ZodEnum<["door", "window", "mirror", "vent", "corner"]>;
            name: z.ZodString;
            position: z.ZodObject<{
                x: z.ZodNumber;
                y: z.ZodNumber;
                z: z.ZodNumber;
            }, "strip", z.ZodTypeAny, {
                x: number;
                y: number;
                z: number;
            }, {
                x: number;
                y: number;
                z: number;
            }>;
            rotation: z.ZodObject<{
                x: z.ZodNumber;
                y: z.ZodNumber;
                z: z.ZodNumber;
                w: z.ZodNumber;
            }, "strip", z.ZodTypeAny, {
                x: number;
                y: number;
                z: number;
                w: number;
            }, {
                x: number;
                y: number;
                z: number;
                w: number;
            }>;
            scale: z.ZodDefault<z.ZodObject<{
                x: z.ZodNumber;
                y: z.ZodNumber;
                z: z.ZodNumber;
            }, "strip", z.ZodTypeAny, {
                x: number;
                y: number;
                z: number;
            }, {
                x: number;
                y: number;
                z: number;
            }>>;
            trackableId: z.ZodOptional<z.ZodString>;
        }, "strip", z.ZodTypeAny, {
            type: "door" | "window" | "mirror" | "vent" | "corner";
            id: string;
            name: string;
            position: {
                x: number;
                y: number;
                z: number;
            };
            rotation: {
                x: number;
                y: number;
                z: number;
                w: number;
            };
            scale: {
                x: number;
                y: number;
                z: number;
            };
            trackableId?: string | undefined;
        }, {
            type: "door" | "window" | "mirror" | "vent" | "corner";
            id: string;
            name: string;
            position: {
                x: number;
                y: number;
                z: number;
            };
            rotation: {
                x: number;
                y: number;
                z: number;
                w: number;
            };
            scale?: {
                x: number;
                y: number;
                z: number;
            } | undefined;
            trackableId?: string | undefined;
        }>, "many">;
        roomDimensions: z.ZodOptional<z.ZodObject<{
            width: z.ZodNumber;
            height: z.ZodNumber;
            depth: z.ZodNumber;
        }, "strip", z.ZodTypeAny, {
            width: number;
            height: number;
            depth: number;
        }, {
            width: number;
            height: number;
            depth: number;
        }>>;
    }, "strip", z.ZodTypeAny, {
        version: number;
        anchors: {
            type: "door" | "window" | "mirror" | "vent" | "corner";
            id: string;
            name: string;
            position: {
                x: number;
                y: number;
                z: number;
            };
            rotation: {
                x: number;
                y: number;
                z: number;
                w: number;
            };
            scale: {
                x: number;
                y: number;
                z: number;
            };
            trackableId?: string | undefined;
        }[];
        roomDimensions?: {
            width: number;
            height: number;
            depth: number;
        } | undefined;
    }, {
        version: number;
        anchors: {
            type: "door" | "window" | "mirror" | "vent" | "corner";
            id: string;
            name: string;
            position: {
                x: number;
                y: number;
                z: number;
            };
            rotation: {
                x: number;
                y: number;
                z: number;
                w: number;
            };
            scale?: {
                x: number;
                y: number;
                z: number;
            } | undefined;
            trackableId?: string | undefined;
        }[];
        roomDimensions?: {
            width: number;
            height: number;
            depth: number;
        } | undefined;
    }>>;
    hostKind: z.ZodOptional<z.ZodLiteral<"desktop">>;
}, "strip", z.ZodTypeAny, {
    id: string;
    hostId: string;
    players: {
        id: string;
        name: string;
        isHost: boolean;
        joinedAt: number;
        frontCameraOptIn: boolean;
        token?: string | undefined;
    }[];
    phase: "lobby" | "scan" | "play" | "ended";
    createdAt: number;
    anchorMapVersion: number;
    anchorMap?: {
        version: number;
        anchors: {
            type: "door" | "window" | "mirror" | "vent" | "corner";
            id: string;
            name: string;
            position: {
                x: number;
                y: number;
                z: number;
            };
            rotation: {
                x: number;
                y: number;
                z: number;
                w: number;
            };
            scale: {
                x: number;
                y: number;
                z: number;
            };
            trackableId?: string | undefined;
        }[];
        roomDimensions?: {
            width: number;
            height: number;
            depth: number;
        } | undefined;
    } | undefined;
    hostKind?: "desktop" | undefined;
}, {
    id: string;
    hostId: string;
    players: {
        id: string;
        name: string;
        isHost: boolean;
        joinedAt: number;
        frontCameraOptIn?: boolean | undefined;
        token?: string | undefined;
    }[];
    phase: "lobby" | "scan" | "play" | "ended";
    createdAt: number;
    anchorMapVersion?: number | undefined;
    anchorMap?: {
        version: number;
        anchors: {
            type: "door" | "window" | "mirror" | "vent" | "corner";
            id: string;
            name: string;
            position: {
                x: number;
                y: number;
                z: number;
            };
            rotation: {
                x: number;
                y: number;
                z: number;
                w: number;
            };
            scale?: {
                x: number;
                y: number;
                z: number;
            } | undefined;
            trackableId?: string | undefined;
        }[];
        roomDimensions?: {
            width: number;
            height: number;
            depth: number;
        } | undefined;
    } | undefined;
    hostKind?: "desktop" | undefined;
}>;
export type Room = z.infer<typeof RoomSchema>;
export declare const PublicRoomSchema: z.ZodObject<{
    id: z.ZodString;
    hostId: z.ZodString;
    players: z.ZodArray<z.ZodObject<Omit<{
        id: z.ZodString;
        name: z.ZodString;
        isHost: z.ZodBoolean;
        joinedAt: z.ZodNumber;
        frontCameraOptIn: z.ZodDefault<z.ZodBoolean>;
        token: z.ZodOptional<z.ZodString>;
    }, "frontCameraOptIn" | "token">, "strip", z.ZodTypeAny, {
        id: string;
        name: string;
        isHost: boolean;
        joinedAt: number;
    }, {
        id: string;
        name: string;
        isHost: boolean;
        joinedAt: number;
    }>, "many">;
    phase: z.ZodEnum<["lobby", "scan", "play", "ended"]>;
    createdAt: z.ZodNumber;
    anchorMapVersion: z.ZodDefault<z.ZodNumber>;
    anchorMap: z.ZodOptional<z.ZodObject<{
        version: z.ZodNumber;
        anchors: z.ZodArray<z.ZodObject<{
            id: z.ZodString;
            type: z.ZodEnum<["door", "window", "mirror", "vent", "corner"]>;
            name: z.ZodString;
            position: z.ZodObject<{
                x: z.ZodNumber;
                y: z.ZodNumber;
                z: z.ZodNumber;
            }, "strip", z.ZodTypeAny, {
                x: number;
                y: number;
                z: number;
            }, {
                x: number;
                y: number;
                z: number;
            }>;
            rotation: z.ZodObject<{
                x: z.ZodNumber;
                y: z.ZodNumber;
                z: z.ZodNumber;
                w: z.ZodNumber;
            }, "strip", z.ZodTypeAny, {
                x: number;
                y: number;
                z: number;
                w: number;
            }, {
                x: number;
                y: number;
                z: number;
                w: number;
            }>;
            scale: z.ZodDefault<z.ZodObject<{
                x: z.ZodNumber;
                y: z.ZodNumber;
                z: z.ZodNumber;
            }, "strip", z.ZodTypeAny, {
                x: number;
                y: number;
                z: number;
            }, {
                x: number;
                y: number;
                z: number;
            }>>;
            trackableId: z.ZodOptional<z.ZodString>;
        }, "strip", z.ZodTypeAny, {
            type: "door" | "window" | "mirror" | "vent" | "corner";
            id: string;
            name: string;
            position: {
                x: number;
                y: number;
                z: number;
            };
            rotation: {
                x: number;
                y: number;
                z: number;
                w: number;
            };
            scale: {
                x: number;
                y: number;
                z: number;
            };
            trackableId?: string | undefined;
        }, {
            type: "door" | "window" | "mirror" | "vent" | "corner";
            id: string;
            name: string;
            position: {
                x: number;
                y: number;
                z: number;
            };
            rotation: {
                x: number;
                y: number;
                z: number;
                w: number;
            };
            scale?: {
                x: number;
                y: number;
                z: number;
            } | undefined;
            trackableId?: string | undefined;
        }>, "many">;
        roomDimensions: z.ZodOptional<z.ZodObject<{
            width: z.ZodNumber;
            height: z.ZodNumber;
            depth: z.ZodNumber;
        }, "strip", z.ZodTypeAny, {
            width: number;
            height: number;
            depth: number;
        }, {
            width: number;
            height: number;
            depth: number;
        }>>;
    }, "strip", z.ZodTypeAny, {
        version: number;
        anchors: {
            type: "door" | "window" | "mirror" | "vent" | "corner";
            id: string;
            name: string;
            position: {
                x: number;
                y: number;
                z: number;
            };
            rotation: {
                x: number;
                y: number;
                z: number;
                w: number;
            };
            scale: {
                x: number;
                y: number;
                z: number;
            };
            trackableId?: string | undefined;
        }[];
        roomDimensions?: {
            width: number;
            height: number;
            depth: number;
        } | undefined;
    }, {
        version: number;
        anchors: {
            type: "door" | "window" | "mirror" | "vent" | "corner";
            id: string;
            name: string;
            position: {
                x: number;
                y: number;
                z: number;
            };
            rotation: {
                x: number;
                y: number;
                z: number;
                w: number;
            };
            scale?: {
                x: number;
                y: number;
                z: number;
            } | undefined;
            trackableId?: string | undefined;
        }[];
        roomDimensions?: {
            width: number;
            height: number;
            depth: number;
        } | undefined;
    }>>;
    hostKind: z.ZodOptional<z.ZodLiteral<"desktop">>;
}, "strip", z.ZodTypeAny, {
    id: string;
    hostId: string;
    players: {
        id: string;
        name: string;
        isHost: boolean;
        joinedAt: number;
    }[];
    phase: "lobby" | "scan" | "play" | "ended";
    createdAt: number;
    anchorMapVersion: number;
    anchorMap?: {
        version: number;
        anchors: {
            type: "door" | "window" | "mirror" | "vent" | "corner";
            id: string;
            name: string;
            position: {
                x: number;
                y: number;
                z: number;
            };
            rotation: {
                x: number;
                y: number;
                z: number;
                w: number;
            };
            scale: {
                x: number;
                y: number;
                z: number;
            };
            trackableId?: string | undefined;
        }[];
        roomDimensions?: {
            width: number;
            height: number;
            depth: number;
        } | undefined;
    } | undefined;
    hostKind?: "desktop" | undefined;
}, {
    id: string;
    hostId: string;
    players: {
        id: string;
        name: string;
        isHost: boolean;
        joinedAt: number;
    }[];
    phase: "lobby" | "scan" | "play" | "ended";
    createdAt: number;
    anchorMapVersion?: number | undefined;
    anchorMap?: {
        version: number;
        anchors: {
            type: "door" | "window" | "mirror" | "vent" | "corner";
            id: string;
            name: string;
            position: {
                x: number;
                y: number;
                z: number;
            };
            rotation: {
                x: number;
                y: number;
                z: number;
                w: number;
            };
            scale?: {
                x: number;
                y: number;
                z: number;
            } | undefined;
            trackableId?: string | undefined;
        }[];
        roomDimensions?: {
            width: number;
            height: number;
            depth: number;
        } | undefined;
    } | undefined;
    hostKind?: "desktop" | undefined;
}>;
export type PublicRoom = z.infer<typeof PublicRoomSchema>;
export declare const CreateRoomRequestSchema: z.ZodObject<{
    hostName: z.ZodString;
    frontCameraOptIn: z.ZodDefault<z.ZodBoolean>;
}, "strip", z.ZodTypeAny, {
    frontCameraOptIn: boolean;
    hostName: string;
}, {
    hostName: string;
    frontCameraOptIn?: boolean | undefined;
}>;
export type CreateRoomRequest = z.infer<typeof CreateRoomRequestSchema>;
export declare const CreateRoomResponseSchema: z.ZodObject<{
    ok: z.ZodBoolean;
    room: z.ZodOptional<z.ZodObject<{
        id: z.ZodString;
        hostId: z.ZodString;
        players: z.ZodArray<z.ZodObject<Omit<{
            id: z.ZodString;
            name: z.ZodString;
            isHost: z.ZodBoolean;
            joinedAt: z.ZodNumber;
            frontCameraOptIn: z.ZodDefault<z.ZodBoolean>;
            token: z.ZodOptional<z.ZodString>;
        }, "frontCameraOptIn" | "token">, "strip", z.ZodTypeAny, {
            id: string;
            name: string;
            isHost: boolean;
            joinedAt: number;
        }, {
            id: string;
            name: string;
            isHost: boolean;
            joinedAt: number;
        }>, "many">;
        phase: z.ZodEnum<["lobby", "scan", "play", "ended"]>;
        createdAt: z.ZodNumber;
        anchorMapVersion: z.ZodDefault<z.ZodNumber>;
        anchorMap: z.ZodOptional<z.ZodObject<{
            version: z.ZodNumber;
            anchors: z.ZodArray<z.ZodObject<{
                id: z.ZodString;
                type: z.ZodEnum<["door", "window", "mirror", "vent", "corner"]>;
                name: z.ZodString;
                position: z.ZodObject<{
                    x: z.ZodNumber;
                    y: z.ZodNumber;
                    z: z.ZodNumber;
                }, "strip", z.ZodTypeAny, {
                    x: number;
                    y: number;
                    z: number;
                }, {
                    x: number;
                    y: number;
                    z: number;
                }>;
                rotation: z.ZodObject<{
                    x: z.ZodNumber;
                    y: z.ZodNumber;
                    z: z.ZodNumber;
                    w: z.ZodNumber;
                }, "strip", z.ZodTypeAny, {
                    x: number;
                    y: number;
                    z: number;
                    w: number;
                }, {
                    x: number;
                    y: number;
                    z: number;
                    w: number;
                }>;
                scale: z.ZodDefault<z.ZodObject<{
                    x: z.ZodNumber;
                    y: z.ZodNumber;
                    z: z.ZodNumber;
                }, "strip", z.ZodTypeAny, {
                    x: number;
                    y: number;
                    z: number;
                }, {
                    x: number;
                    y: number;
                    z: number;
                }>>;
                trackableId: z.ZodOptional<z.ZodString>;
            }, "strip", z.ZodTypeAny, {
                type: "door" | "window" | "mirror" | "vent" | "corner";
                id: string;
                name: string;
                position: {
                    x: number;
                    y: number;
                    z: number;
                };
                rotation: {
                    x: number;
                    y: number;
                    z: number;
                    w: number;
                };
                scale: {
                    x: number;
                    y: number;
                    z: number;
                };
                trackableId?: string | undefined;
            }, {
                type: "door" | "window" | "mirror" | "vent" | "corner";
                id: string;
                name: string;
                position: {
                    x: number;
                    y: number;
                    z: number;
                };
                rotation: {
                    x: number;
                    y: number;
                    z: number;
                    w: number;
                };
                scale?: {
                    x: number;
                    y: number;
                    z: number;
                } | undefined;
                trackableId?: string | undefined;
            }>, "many">;
            roomDimensions: z.ZodOptional<z.ZodObject<{
                width: z.ZodNumber;
                height: z.ZodNumber;
                depth: z.ZodNumber;
            }, "strip", z.ZodTypeAny, {
                width: number;
                height: number;
                depth: number;
            }, {
                width: number;
                height: number;
                depth: number;
            }>>;
        }, "strip", z.ZodTypeAny, {
            version: number;
            anchors: {
                type: "door" | "window" | "mirror" | "vent" | "corner";
                id: string;
                name: string;
                position: {
                    x: number;
                    y: number;
                    z: number;
                };
                rotation: {
                    x: number;
                    y: number;
                    z: number;
                    w: number;
                };
                scale: {
                    x: number;
                    y: number;
                    z: number;
                };
                trackableId?: string | undefined;
            }[];
            roomDimensions?: {
                width: number;
                height: number;
                depth: number;
            } | undefined;
        }, {
            version: number;
            anchors: {
                type: "door" | "window" | "mirror" | "vent" | "corner";
                id: string;
                name: string;
                position: {
                    x: number;
                    y: number;
                    z: number;
                };
                rotation: {
                    x: number;
                    y: number;
                    z: number;
                    w: number;
                };
                scale?: {
                    x: number;
                    y: number;
                    z: number;
                } | undefined;
                trackableId?: string | undefined;
            }[];
            roomDimensions?: {
                width: number;
                height: number;
                depth: number;
            } | undefined;
        }>>;
        hostKind: z.ZodOptional<z.ZodLiteral<"desktop">>;
    }, "strip", z.ZodTypeAny, {
        id: string;
        hostId: string;
        players: {
            id: string;
            name: string;
            isHost: boolean;
            joinedAt: number;
        }[];
        phase: "lobby" | "scan" | "play" | "ended";
        createdAt: number;
        anchorMapVersion: number;
        anchorMap?: {
            version: number;
            anchors: {
                type: "door" | "window" | "mirror" | "vent" | "corner";
                id: string;
                name: string;
                position: {
                    x: number;
                    y: number;
                    z: number;
                };
                rotation: {
                    x: number;
                    y: number;
                    z: number;
                    w: number;
                };
                scale: {
                    x: number;
                    y: number;
                    z: number;
                };
                trackableId?: string | undefined;
            }[];
            roomDimensions?: {
                width: number;
                height: number;
                depth: number;
            } | undefined;
        } | undefined;
        hostKind?: "desktop" | undefined;
    }, {
        id: string;
        hostId: string;
        players: {
            id: string;
            name: string;
            isHost: boolean;
            joinedAt: number;
        }[];
        phase: "lobby" | "scan" | "play" | "ended";
        createdAt: number;
        anchorMapVersion?: number | undefined;
        anchorMap?: {
            version: number;
            anchors: {
                type: "door" | "window" | "mirror" | "vent" | "corner";
                id: string;
                name: string;
                position: {
                    x: number;
                    y: number;
                    z: number;
                };
                rotation: {
                    x: number;
                    y: number;
                    z: number;
                    w: number;
                };
                scale?: {
                    x: number;
                    y: number;
                    z: number;
                } | undefined;
                trackableId?: string | undefined;
            }[];
            roomDimensions?: {
                width: number;
                height: number;
                depth: number;
            } | undefined;
        } | undefined;
        hostKind?: "desktop" | undefined;
    }>>;
    hostPlayer: z.ZodOptional<z.ZodObject<Omit<{
        id: z.ZodString;
        name: z.ZodString;
        isHost: z.ZodBoolean;
        joinedAt: z.ZodNumber;
        frontCameraOptIn: z.ZodDefault<z.ZodBoolean>;
        token: z.ZodOptional<z.ZodString>;
    }, "frontCameraOptIn" | "token">, "strip", z.ZodTypeAny, {
        id: string;
        name: string;
        isHost: boolean;
        joinedAt: number;
    }, {
        id: string;
        name: string;
        isHost: boolean;
        joinedAt: number;
    }>>;
    partyId: z.ZodOptional<z.ZodString>;
    error: z.ZodOptional<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    ok: boolean;
    room?: {
        id: string;
        hostId: string;
        players: {
            id: string;
            name: string;
            isHost: boolean;
            joinedAt: number;
        }[];
        phase: "lobby" | "scan" | "play" | "ended";
        createdAt: number;
        anchorMapVersion: number;
        anchorMap?: {
            version: number;
            anchors: {
                type: "door" | "window" | "mirror" | "vent" | "corner";
                id: string;
                name: string;
                position: {
                    x: number;
                    y: number;
                    z: number;
                };
                rotation: {
                    x: number;
                    y: number;
                    z: number;
                    w: number;
                };
                scale: {
                    x: number;
                    y: number;
                    z: number;
                };
                trackableId?: string | undefined;
            }[];
            roomDimensions?: {
                width: number;
                height: number;
                depth: number;
            } | undefined;
        } | undefined;
        hostKind?: "desktop" | undefined;
    } | undefined;
    hostPlayer?: {
        id: string;
        name: string;
        isHost: boolean;
        joinedAt: number;
    } | undefined;
    partyId?: string | undefined;
    error?: string | undefined;
}, {
    ok: boolean;
    room?: {
        id: string;
        hostId: string;
        players: {
            id: string;
            name: string;
            isHost: boolean;
            joinedAt: number;
        }[];
        phase: "lobby" | "scan" | "play" | "ended";
        createdAt: number;
        anchorMapVersion?: number | undefined;
        anchorMap?: {
            version: number;
            anchors: {
                type: "door" | "window" | "mirror" | "vent" | "corner";
                id: string;
                name: string;
                position: {
                    x: number;
                    y: number;
                    z: number;
                };
                rotation: {
                    x: number;
                    y: number;
                    z: number;
                    w: number;
                };
                scale?: {
                    x: number;
                    y: number;
                    z: number;
                } | undefined;
                trackableId?: string | undefined;
            }[];
            roomDimensions?: {
                width: number;
                height: number;
                depth: number;
            } | undefined;
        } | undefined;
        hostKind?: "desktop" | undefined;
    } | undefined;
    hostPlayer?: {
        id: string;
        name: string;
        isHost: boolean;
        joinedAt: number;
    } | undefined;
    partyId?: string | undefined;
    error?: string | undefined;
}>;
export type CreateRoomResponse = z.infer<typeof CreateRoomResponseSchema>;
export declare const JoinRequestSchema: z.ZodObject<{
    partyId: z.ZodString;
    playerName: z.ZodString;
    frontCameraOptIn: z.ZodDefault<z.ZodBoolean>;
    token: z.ZodOptional<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    frontCameraOptIn: boolean;
    partyId: string;
    playerName: string;
    token?: string | undefined;
}, {
    partyId: string;
    playerName: string;
    frontCameraOptIn?: boolean | undefined;
    token?: string | undefined;
}>;
export type JoinRequest = z.infer<typeof JoinRequestSchema>;
export declare const JoinResponseSchema: z.ZodObject<{
    ok: z.ZodBoolean;
    playerId: z.ZodOptional<z.ZodString>;
    token: z.ZodOptional<z.ZodString>;
    room: z.ZodOptional<z.ZodObject<{
        id: z.ZodString;
        hostId: z.ZodString;
        players: z.ZodArray<z.ZodObject<Omit<{
            id: z.ZodString;
            name: z.ZodString;
            isHost: z.ZodBoolean;
            joinedAt: z.ZodNumber;
            frontCameraOptIn: z.ZodDefault<z.ZodBoolean>;
            token: z.ZodOptional<z.ZodString>;
        }, "frontCameraOptIn" | "token">, "strip", z.ZodTypeAny, {
            id: string;
            name: string;
            isHost: boolean;
            joinedAt: number;
        }, {
            id: string;
            name: string;
            isHost: boolean;
            joinedAt: number;
        }>, "many">;
        phase: z.ZodEnum<["lobby", "scan", "play", "ended"]>;
        createdAt: z.ZodNumber;
        anchorMapVersion: z.ZodDefault<z.ZodNumber>;
        anchorMap: z.ZodOptional<z.ZodObject<{
            version: z.ZodNumber;
            anchors: z.ZodArray<z.ZodObject<{
                id: z.ZodString;
                type: z.ZodEnum<["door", "window", "mirror", "vent", "corner"]>;
                name: z.ZodString;
                position: z.ZodObject<{
                    x: z.ZodNumber;
                    y: z.ZodNumber;
                    z: z.ZodNumber;
                }, "strip", z.ZodTypeAny, {
                    x: number;
                    y: number;
                    z: number;
                }, {
                    x: number;
                    y: number;
                    z: number;
                }>;
                rotation: z.ZodObject<{
                    x: z.ZodNumber;
                    y: z.ZodNumber;
                    z: z.ZodNumber;
                    w: z.ZodNumber;
                }, "strip", z.ZodTypeAny, {
                    x: number;
                    y: number;
                    z: number;
                    w: number;
                }, {
                    x: number;
                    y: number;
                    z: number;
                    w: number;
                }>;
                scale: z.ZodDefault<z.ZodObject<{
                    x: z.ZodNumber;
                    y: z.ZodNumber;
                    z: z.ZodNumber;
                }, "strip", z.ZodTypeAny, {
                    x: number;
                    y: number;
                    z: number;
                }, {
                    x: number;
                    y: number;
                    z: number;
                }>>;
                trackableId: z.ZodOptional<z.ZodString>;
            }, "strip", z.ZodTypeAny, {
                type: "door" | "window" | "mirror" | "vent" | "corner";
                id: string;
                name: string;
                position: {
                    x: number;
                    y: number;
                    z: number;
                };
                rotation: {
                    x: number;
                    y: number;
                    z: number;
                    w: number;
                };
                scale: {
                    x: number;
                    y: number;
                    z: number;
                };
                trackableId?: string | undefined;
            }, {
                type: "door" | "window" | "mirror" | "vent" | "corner";
                id: string;
                name: string;
                position: {
                    x: number;
                    y: number;
                    z: number;
                };
                rotation: {
                    x: number;
                    y: number;
                    z: number;
                    w: number;
                };
                scale?: {
                    x: number;
                    y: number;
                    z: number;
                } | undefined;
                trackableId?: string | undefined;
            }>, "many">;
            roomDimensions: z.ZodOptional<z.ZodObject<{
                width: z.ZodNumber;
                height: z.ZodNumber;
                depth: z.ZodNumber;
            }, "strip", z.ZodTypeAny, {
                width: number;
                height: number;
                depth: number;
            }, {
                width: number;
                height: number;
                depth: number;
            }>>;
        }, "strip", z.ZodTypeAny, {
            version: number;
            anchors: {
                type: "door" | "window" | "mirror" | "vent" | "corner";
                id: string;
                name: string;
                position: {
                    x: number;
                    y: number;
                    z: number;
                };
                rotation: {
                    x: number;
                    y: number;
                    z: number;
                    w: number;
                };
                scale: {
                    x: number;
                    y: number;
                    z: number;
                };
                trackableId?: string | undefined;
            }[];
            roomDimensions?: {
                width: number;
                height: number;
                depth: number;
            } | undefined;
        }, {
            version: number;
            anchors: {
                type: "door" | "window" | "mirror" | "vent" | "corner";
                id: string;
                name: string;
                position: {
                    x: number;
                    y: number;
                    z: number;
                };
                rotation: {
                    x: number;
                    y: number;
                    z: number;
                    w: number;
                };
                scale?: {
                    x: number;
                    y: number;
                    z: number;
                } | undefined;
                trackableId?: string | undefined;
            }[];
            roomDimensions?: {
                width: number;
                height: number;
                depth: number;
            } | undefined;
        }>>;
        hostKind: z.ZodOptional<z.ZodLiteral<"desktop">>;
    }, "strip", z.ZodTypeAny, {
        id: string;
        hostId: string;
        players: {
            id: string;
            name: string;
            isHost: boolean;
            joinedAt: number;
        }[];
        phase: "lobby" | "scan" | "play" | "ended";
        createdAt: number;
        anchorMapVersion: number;
        anchorMap?: {
            version: number;
            anchors: {
                type: "door" | "window" | "mirror" | "vent" | "corner";
                id: string;
                name: string;
                position: {
                    x: number;
                    y: number;
                    z: number;
                };
                rotation: {
                    x: number;
                    y: number;
                    z: number;
                    w: number;
                };
                scale: {
                    x: number;
                    y: number;
                    z: number;
                };
                trackableId?: string | undefined;
            }[];
            roomDimensions?: {
                width: number;
                height: number;
                depth: number;
            } | undefined;
        } | undefined;
        hostKind?: "desktop" | undefined;
    }, {
        id: string;
        hostId: string;
        players: {
            id: string;
            name: string;
            isHost: boolean;
            joinedAt: number;
        }[];
        phase: "lobby" | "scan" | "play" | "ended";
        createdAt: number;
        anchorMapVersion?: number | undefined;
        anchorMap?: {
            version: number;
            anchors: {
                type: "door" | "window" | "mirror" | "vent" | "corner";
                id: string;
                name: string;
                position: {
                    x: number;
                    y: number;
                    z: number;
                };
                rotation: {
                    x: number;
                    y: number;
                    z: number;
                    w: number;
                };
                scale?: {
                    x: number;
                    y: number;
                    z: number;
                } | undefined;
                trackableId?: string | undefined;
            }[];
            roomDimensions?: {
                width: number;
                height: number;
                depth: number;
            } | undefined;
        } | undefined;
        hostKind?: "desktop" | undefined;
    }>>;
    error: z.ZodOptional<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    ok: boolean;
    token?: string | undefined;
    room?: {
        id: string;
        hostId: string;
        players: {
            id: string;
            name: string;
            isHost: boolean;
            joinedAt: number;
        }[];
        phase: "lobby" | "scan" | "play" | "ended";
        createdAt: number;
        anchorMapVersion: number;
        anchorMap?: {
            version: number;
            anchors: {
                type: "door" | "window" | "mirror" | "vent" | "corner";
                id: string;
                name: string;
                position: {
                    x: number;
                    y: number;
                    z: number;
                };
                rotation: {
                    x: number;
                    y: number;
                    z: number;
                    w: number;
                };
                scale: {
                    x: number;
                    y: number;
                    z: number;
                };
                trackableId?: string | undefined;
            }[];
            roomDimensions?: {
                width: number;
                height: number;
                depth: number;
            } | undefined;
        } | undefined;
        hostKind?: "desktop" | undefined;
    } | undefined;
    error?: string | undefined;
    playerId?: string | undefined;
}, {
    ok: boolean;
    token?: string | undefined;
    room?: {
        id: string;
        hostId: string;
        players: {
            id: string;
            name: string;
            isHost: boolean;
            joinedAt: number;
        }[];
        phase: "lobby" | "scan" | "play" | "ended";
        createdAt: number;
        anchorMapVersion?: number | undefined;
        anchorMap?: {
            version: number;
            anchors: {
                type: "door" | "window" | "mirror" | "vent" | "corner";
                id: string;
                name: string;
                position: {
                    x: number;
                    y: number;
                    z: number;
                };
                rotation: {
                    x: number;
                    y: number;
                    z: number;
                    w: number;
                };
                scale?: {
                    x: number;
                    y: number;
                    z: number;
                } | undefined;
                trackableId?: string | undefined;
            }[];
            roomDimensions?: {
                width: number;
                height: number;
                depth: number;
            } | undefined;
        } | undefined;
        hostKind?: "desktop" | undefined;
    } | undefined;
    error?: string | undefined;
    playerId?: string | undefined;
}>;
export type JoinResponse = z.infer<typeof JoinResponseSchema>;
export declare const ReadyRequestSchema: z.ZodObject<{
    playerId: z.ZodString;
    token: z.ZodString;
    ready: z.ZodBoolean;
}, "strip", z.ZodTypeAny, {
    token: string;
    playerId: string;
    ready: boolean;
}, {
    token: string;
    playerId: string;
    ready: boolean;
}>;
export type ReadyRequest = z.infer<typeof ReadyRequestSchema>;
export declare const ReadyResponseSchema: z.ZodObject<{
    ok: z.ZodBoolean;
    allReady: z.ZodOptional<z.ZodBoolean>;
    error: z.ZodOptional<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    ok: boolean;
    error?: string | undefined;
    allReady?: boolean | undefined;
}, {
    ok: boolean;
    error?: string | undefined;
    allReady?: boolean | undefined;
}>;
export type ReadyResponse = z.infer<typeof ReadyResponseSchema>;
export declare const ReconnectRequestSchema: z.ZodObject<{
    partyId: z.ZodString;
    token: z.ZodString;
}, "strip", z.ZodTypeAny, {
    token: string;
    partyId: string;
}, {
    token: string;
    partyId: string;
}>;
export type ReconnectRequest = z.infer<typeof ReconnectRequestSchema>;
export declare const ReconnectResponseSchema: z.ZodObject<{
    ok: z.ZodBoolean;
    playerId: z.ZodOptional<z.ZodString>;
    room: z.ZodOptional<z.ZodObject<{
        id: z.ZodString;
        hostId: z.ZodString;
        players: z.ZodArray<z.ZodObject<Omit<{
            id: z.ZodString;
            name: z.ZodString;
            isHost: z.ZodBoolean;
            joinedAt: z.ZodNumber;
            frontCameraOptIn: z.ZodDefault<z.ZodBoolean>;
            token: z.ZodOptional<z.ZodString>;
        }, "frontCameraOptIn" | "token">, "strip", z.ZodTypeAny, {
            id: string;
            name: string;
            isHost: boolean;
            joinedAt: number;
        }, {
            id: string;
            name: string;
            isHost: boolean;
            joinedAt: number;
        }>, "many">;
        phase: z.ZodEnum<["lobby", "scan", "play", "ended"]>;
        createdAt: z.ZodNumber;
        anchorMapVersion: z.ZodDefault<z.ZodNumber>;
        anchorMap: z.ZodOptional<z.ZodObject<{
            version: z.ZodNumber;
            anchors: z.ZodArray<z.ZodObject<{
                id: z.ZodString;
                type: z.ZodEnum<["door", "window", "mirror", "vent", "corner"]>;
                name: z.ZodString;
                position: z.ZodObject<{
                    x: z.ZodNumber;
                    y: z.ZodNumber;
                    z: z.ZodNumber;
                }, "strip", z.ZodTypeAny, {
                    x: number;
                    y: number;
                    z: number;
                }, {
                    x: number;
                    y: number;
                    z: number;
                }>;
                rotation: z.ZodObject<{
                    x: z.ZodNumber;
                    y: z.ZodNumber;
                    z: z.ZodNumber;
                    w: z.ZodNumber;
                }, "strip", z.ZodTypeAny, {
                    x: number;
                    y: number;
                    z: number;
                    w: number;
                }, {
                    x: number;
                    y: number;
                    z: number;
                    w: number;
                }>;
                scale: z.ZodDefault<z.ZodObject<{
                    x: z.ZodNumber;
                    y: z.ZodNumber;
                    z: z.ZodNumber;
                }, "strip", z.ZodTypeAny, {
                    x: number;
                    y: number;
                    z: number;
                }, {
                    x: number;
                    y: number;
                    z: number;
                }>>;
                trackableId: z.ZodOptional<z.ZodString>;
            }, "strip", z.ZodTypeAny, {
                type: "door" | "window" | "mirror" | "vent" | "corner";
                id: string;
                name: string;
                position: {
                    x: number;
                    y: number;
                    z: number;
                };
                rotation: {
                    x: number;
                    y: number;
                    z: number;
                    w: number;
                };
                scale: {
                    x: number;
                    y: number;
                    z: number;
                };
                trackableId?: string | undefined;
            }, {
                type: "door" | "window" | "mirror" | "vent" | "corner";
                id: string;
                name: string;
                position: {
                    x: number;
                    y: number;
                    z: number;
                };
                rotation: {
                    x: number;
                    y: number;
                    z: number;
                    w: number;
                };
                scale?: {
                    x: number;
                    y: number;
                    z: number;
                } | undefined;
                trackableId?: string | undefined;
            }>, "many">;
            roomDimensions: z.ZodOptional<z.ZodObject<{
                width: z.ZodNumber;
                height: z.ZodNumber;
                depth: z.ZodNumber;
            }, "strip", z.ZodTypeAny, {
                width: number;
                height: number;
                depth: number;
            }, {
                width: number;
                height: number;
                depth: number;
            }>>;
        }, "strip", z.ZodTypeAny, {
            version: number;
            anchors: {
                type: "door" | "window" | "mirror" | "vent" | "corner";
                id: string;
                name: string;
                position: {
                    x: number;
                    y: number;
                    z: number;
                };
                rotation: {
                    x: number;
                    y: number;
                    z: number;
                    w: number;
                };
                scale: {
                    x: number;
                    y: number;
                    z: number;
                };
                trackableId?: string | undefined;
            }[];
            roomDimensions?: {
                width: number;
                height: number;
                depth: number;
            } | undefined;
        }, {
            version: number;
            anchors: {
                type: "door" | "window" | "mirror" | "vent" | "corner";
                id: string;
                name: string;
                position: {
                    x: number;
                    y: number;
                    z: number;
                };
                rotation: {
                    x: number;
                    y: number;
                    z: number;
                    w: number;
                };
                scale?: {
                    x: number;
                    y: number;
                    z: number;
                } | undefined;
                trackableId?: string | undefined;
            }[];
            roomDimensions?: {
                width: number;
                height: number;
                depth: number;
            } | undefined;
        }>>;
        hostKind: z.ZodOptional<z.ZodLiteral<"desktop">>;
    }, "strip", z.ZodTypeAny, {
        id: string;
        hostId: string;
        players: {
            id: string;
            name: string;
            isHost: boolean;
            joinedAt: number;
        }[];
        phase: "lobby" | "scan" | "play" | "ended";
        createdAt: number;
        anchorMapVersion: number;
        anchorMap?: {
            version: number;
            anchors: {
                type: "door" | "window" | "mirror" | "vent" | "corner";
                id: string;
                name: string;
                position: {
                    x: number;
                    y: number;
                    z: number;
                };
                rotation: {
                    x: number;
                    y: number;
                    z: number;
                    w: number;
                };
                scale: {
                    x: number;
                    y: number;
                    z: number;
                };
                trackableId?: string | undefined;
            }[];
            roomDimensions?: {
                width: number;
                height: number;
                depth: number;
            } | undefined;
        } | undefined;
        hostKind?: "desktop" | undefined;
    }, {
        id: string;
        hostId: string;
        players: {
            id: string;
            name: string;
            isHost: boolean;
            joinedAt: number;
        }[];
        phase: "lobby" | "scan" | "play" | "ended";
        createdAt: number;
        anchorMapVersion?: number | undefined;
        anchorMap?: {
            version: number;
            anchors: {
                type: "door" | "window" | "mirror" | "vent" | "corner";
                id: string;
                name: string;
                position: {
                    x: number;
                    y: number;
                    z: number;
                };
                rotation: {
                    x: number;
                    y: number;
                    z: number;
                    w: number;
                };
                scale?: {
                    x: number;
                    y: number;
                    z: number;
                } | undefined;
                trackableId?: string | undefined;
            }[];
            roomDimensions?: {
                width: number;
                height: number;
                depth: number;
            } | undefined;
        } | undefined;
        hostKind?: "desktop" | undefined;
    }>>;
    privateView: z.ZodOptional<z.ZodUnknown>;
    error: z.ZodOptional<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    ok: boolean;
    room?: {
        id: string;
        hostId: string;
        players: {
            id: string;
            name: string;
            isHost: boolean;
            joinedAt: number;
        }[];
        phase: "lobby" | "scan" | "play" | "ended";
        createdAt: number;
        anchorMapVersion: number;
        anchorMap?: {
            version: number;
            anchors: {
                type: "door" | "window" | "mirror" | "vent" | "corner";
                id: string;
                name: string;
                position: {
                    x: number;
                    y: number;
                    z: number;
                };
                rotation: {
                    x: number;
                    y: number;
                    z: number;
                    w: number;
                };
                scale: {
                    x: number;
                    y: number;
                    z: number;
                };
                trackableId?: string | undefined;
            }[];
            roomDimensions?: {
                width: number;
                height: number;
                depth: number;
            } | undefined;
        } | undefined;
        hostKind?: "desktop" | undefined;
    } | undefined;
    error?: string | undefined;
    playerId?: string | undefined;
    privateView?: unknown;
}, {
    ok: boolean;
    room?: {
        id: string;
        hostId: string;
        players: {
            id: string;
            name: string;
            isHost: boolean;
            joinedAt: number;
        }[];
        phase: "lobby" | "scan" | "play" | "ended";
        createdAt: number;
        anchorMapVersion?: number | undefined;
        anchorMap?: {
            version: number;
            anchors: {
                type: "door" | "window" | "mirror" | "vent" | "corner";
                id: string;
                name: string;
                position: {
                    x: number;
                    y: number;
                    z: number;
                };
                rotation: {
                    x: number;
                    y: number;
                    z: number;
                    w: number;
                };
                scale?: {
                    x: number;
                    y: number;
                    z: number;
                } | undefined;
                trackableId?: string | undefined;
            }[];
            roomDimensions?: {
                width: number;
                height: number;
                depth: number;
            } | undefined;
        } | undefined;
        hostKind?: "desktop" | undefined;
    } | undefined;
    error?: string | undefined;
    playerId?: string | undefined;
    privateView?: unknown;
}>;
export type ReconnectResponse = z.infer<typeof ReconnectResponseSchema>;
export declare const AllStopSchema: z.ZodObject<{
    reason: z.ZodString;
    triggeredBy: z.ZodString;
    timestamp: z.ZodNumber;
}, "strip", z.ZodTypeAny, {
    reason: string;
    triggeredBy: string;
    timestamp: number;
}, {
    reason: string;
    triggeredBy: string;
    timestamp: number;
}>;
export type AllStop = z.infer<typeof AllStopSchema>;
export declare const PhaseChangeSchema: z.ZodObject<{
    from: z.ZodEnum<["lobby", "scan", "play", "ended"]>;
    to: z.ZodEnum<["lobby", "scan", "play", "ended"]>;
    timestamp: z.ZodNumber;
}, "strip", z.ZodTypeAny, {
    timestamp: number;
    from: "lobby" | "scan" | "play" | "ended";
    to: "lobby" | "scan" | "play" | "ended";
}, {
    timestamp: number;
    from: "lobby" | "scan" | "play" | "ended";
    to: "lobby" | "scan" | "play" | "ended";
}>;
export type PhaseChange = z.infer<typeof PhaseChangeSchema>;
export declare const PrivateViewSchema: z.ZodObject<{
    playerId: z.ZodString;
    visibleAnchors: z.ZodArray<z.ZodObject<{
        id: z.ZodString;
        type: z.ZodEnum<["door", "window", "mirror", "vent", "corner"]>;
        name: z.ZodString;
        position: z.ZodObject<{
            x: z.ZodNumber;
            y: z.ZodNumber;
            z: z.ZodNumber;
        }, "strip", z.ZodTypeAny, {
            x: number;
            y: number;
            z: number;
        }, {
            x: number;
            y: number;
            z: number;
        }>;
        rotation: z.ZodObject<{
            x: z.ZodNumber;
            y: z.ZodNumber;
            z: z.ZodNumber;
            w: z.ZodNumber;
        }, "strip", z.ZodTypeAny, {
            x: number;
            y: number;
            z: number;
            w: number;
        }, {
            x: number;
            y: number;
            z: number;
            w: number;
        }>;
        scale: z.ZodDefault<z.ZodObject<{
            x: z.ZodNumber;
            y: z.ZodNumber;
            z: z.ZodNumber;
        }, "strip", z.ZodTypeAny, {
            x: number;
            y: number;
            z: number;
        }, {
            x: number;
            y: number;
            z: number;
        }>>;
        trackableId: z.ZodOptional<z.ZodString>;
    }, "strip", z.ZodTypeAny, {
        type: "door" | "window" | "mirror" | "vent" | "corner";
        id: string;
        name: string;
        position: {
            x: number;
            y: number;
            z: number;
        };
        rotation: {
            x: number;
            y: number;
            z: number;
            w: number;
        };
        scale: {
            x: number;
            y: number;
            z: number;
        };
        trackableId?: string | undefined;
    }, {
        type: "door" | "window" | "mirror" | "vent" | "corner";
        id: string;
        name: string;
        position: {
            x: number;
            y: number;
            z: number;
        };
        rotation: {
            x: number;
            y: number;
            z: number;
            w: number;
        };
        scale?: {
            x: number;
            y: number;
            z: number;
        } | undefined;
        trackableId?: string | undefined;
    }>, "many">;
    otherPlayers: z.ZodArray<z.ZodObject<Omit<{
        id: z.ZodString;
        name: z.ZodString;
        isHost: z.ZodBoolean;
        joinedAt: z.ZodNumber;
        frontCameraOptIn: z.ZodDefault<z.ZodBoolean>;
        token: z.ZodOptional<z.ZodString>;
    }, "frontCameraOptIn" | "token">, "strip", z.ZodTypeAny, {
        id: string;
        name: string;
        isHost: boolean;
        joinedAt: number;
    }, {
        id: string;
        name: string;
        isHost: boolean;
        joinedAt: number;
    }>, "many">;
    phase: z.ZodEnum<["lobby", "scan", "play", "ended"]>;
    isHost: z.ZodBoolean;
    anchorMapVersion: z.ZodNumber;
    personalState: z.ZodRecord<z.ZodString, z.ZodUnknown>;
}, "strip", z.ZodTypeAny, {
    isHost: boolean;
    phase: "lobby" | "scan" | "play" | "ended";
    anchorMapVersion: number;
    playerId: string;
    visibleAnchors: {
        type: "door" | "window" | "mirror" | "vent" | "corner";
        id: string;
        name: string;
        position: {
            x: number;
            y: number;
            z: number;
        };
        rotation: {
            x: number;
            y: number;
            z: number;
            w: number;
        };
        scale: {
            x: number;
            y: number;
            z: number;
        };
        trackableId?: string | undefined;
    }[];
    otherPlayers: {
        id: string;
        name: string;
        isHost: boolean;
        joinedAt: number;
    }[];
    personalState: Record<string, unknown>;
}, {
    isHost: boolean;
    phase: "lobby" | "scan" | "play" | "ended";
    anchorMapVersion: number;
    playerId: string;
    visibleAnchors: {
        type: "door" | "window" | "mirror" | "vent" | "corner";
        id: string;
        name: string;
        position: {
            x: number;
            y: number;
            z: number;
        };
        rotation: {
            x: number;
            y: number;
            z: number;
            w: number;
        };
        scale?: {
            x: number;
            y: number;
            z: number;
        } | undefined;
        trackableId?: string | undefined;
    }[];
    otherPlayers: {
        id: string;
        name: string;
        isHost: boolean;
        joinedAt: number;
    }[];
    personalState: Record<string, unknown>;
}>;
export type PrivateView = z.infer<typeof PrivateViewSchema>;
export declare const ClientToServerEvents: {
    readonly createRoom: z.ZodObject<{
        hostName: z.ZodString;
        frontCameraOptIn: z.ZodDefault<z.ZodBoolean>;
    }, "strip", z.ZodTypeAny, {
        frontCameraOptIn: boolean;
        hostName: string;
    }, {
        hostName: string;
        frontCameraOptIn?: boolean | undefined;
    }>;
    readonly join: z.ZodObject<{
        partyId: z.ZodString;
        playerName: z.ZodString;
        frontCameraOptIn: z.ZodDefault<z.ZodBoolean>;
        token: z.ZodOptional<z.ZodString>;
    }, "strip", z.ZodTypeAny, {
        frontCameraOptIn: boolean;
        partyId: string;
        playerName: string;
        token?: string | undefined;
    }, {
        partyId: string;
        playerName: string;
        frontCameraOptIn?: boolean | undefined;
        token?: string | undefined;
    }>;
    readonly reconnect: z.ZodObject<{
        partyId: z.ZodString;
        token: z.ZodString;
    }, "strip", z.ZodTypeAny, {
        token: string;
        partyId: string;
    }, {
        token: string;
        partyId: string;
    }>;
    readonly leave: z.ZodObject<{
        playerId: z.ZodString;
        token: z.ZodString;
    }, "strip", z.ZodTypeAny, {
        token: string;
        playerId: string;
    }, {
        token: string;
        playerId: string;
    }>;
    readonly ready: z.ZodObject<{
        playerId: z.ZodString;
        token: z.ZodString;
        ready: z.ZodBoolean;
    }, "strip", z.ZodTypeAny, {
        token: string;
        playerId: string;
        ready: boolean;
    }, {
        token: string;
        playerId: string;
        ready: boolean;
    }>;
    readonly anchorTagged: z.ZodObject<{
        anchor: z.ZodObject<{
            id: z.ZodString;
            type: z.ZodEnum<["door", "window", "mirror", "vent", "corner"]>;
            name: z.ZodString;
            position: z.ZodObject<{
                x: z.ZodNumber;
                y: z.ZodNumber;
                z: z.ZodNumber;
            }, "strip", z.ZodTypeAny, {
                x: number;
                y: number;
                z: number;
            }, {
                x: number;
                y: number;
                z: number;
            }>;
            rotation: z.ZodObject<{
                x: z.ZodNumber;
                y: z.ZodNumber;
                z: z.ZodNumber;
                w: z.ZodNumber;
            }, "strip", z.ZodTypeAny, {
                x: number;
                y: number;
                z: number;
                w: number;
            }, {
                x: number;
                y: number;
                z: number;
                w: number;
            }>;
            scale: z.ZodDefault<z.ZodObject<{
                x: z.ZodNumber;
                y: z.ZodNumber;
                z: z.ZodNumber;
            }, "strip", z.ZodTypeAny, {
                x: number;
                y: number;
                z: number;
            }, {
                x: number;
                y: number;
                z: number;
            }>>;
            trackableId: z.ZodOptional<z.ZodString>;
        }, "strip", z.ZodTypeAny, {
            type: "door" | "window" | "mirror" | "vent" | "corner";
            id: string;
            name: string;
            position: {
                x: number;
                y: number;
                z: number;
            };
            rotation: {
                x: number;
                y: number;
                z: number;
                w: number;
            };
            scale: {
                x: number;
                y: number;
                z: number;
            };
            trackableId?: string | undefined;
        }, {
            type: "door" | "window" | "mirror" | "vent" | "corner";
            id: string;
            name: string;
            position: {
                x: number;
                y: number;
                z: number;
            };
            rotation: {
                x: number;
                y: number;
                z: number;
                w: number;
            };
            scale?: {
                x: number;
                y: number;
                z: number;
            } | undefined;
            trackableId?: string | undefined;
        }>;
    }, "strip", z.ZodTypeAny, {
        anchor: {
            type: "door" | "window" | "mirror" | "vent" | "corner";
            id: string;
            name: string;
            position: {
                x: number;
                y: number;
                z: number;
            };
            rotation: {
                x: number;
                y: number;
                z: number;
                w: number;
            };
            scale: {
                x: number;
                y: number;
                z: number;
            };
            trackableId?: string | undefined;
        };
    }, {
        anchor: {
            type: "door" | "window" | "mirror" | "vent" | "corner";
            id: string;
            name: string;
            position: {
                x: number;
                y: number;
                z: number;
            };
            rotation: {
                x: number;
                y: number;
                z: number;
                w: number;
            };
            scale?: {
                x: number;
                y: number;
                z: number;
            } | undefined;
            trackableId?: string | undefined;
        };
    }>;
    readonly allStop: z.ZodObject<{
        reason: z.ZodString;
        triggeredBy: z.ZodString;
        timestamp: z.ZodNumber;
    }, "strip", z.ZodTypeAny, {
        reason: string;
        triggeredBy: string;
        timestamp: number;
    }, {
        reason: string;
        triggeredBy: string;
        timestamp: number;
    }>;
    readonly phaseRequest: z.ZodObject<{
        targetPhase: z.ZodEnum<["scan", "play"]>;
    }, "strip", z.ZodTypeAny, {
        targetPhase: "scan" | "play";
    }, {
        targetPhase: "scan" | "play";
    }>;
};
export declare const ServerToClientEvents: {
    readonly roomCreated: z.ZodObject<{
        ok: z.ZodBoolean;
        room: z.ZodOptional<z.ZodObject<{
            id: z.ZodString;
            hostId: z.ZodString;
            players: z.ZodArray<z.ZodObject<Omit<{
                id: z.ZodString;
                name: z.ZodString;
                isHost: z.ZodBoolean;
                joinedAt: z.ZodNumber;
                frontCameraOptIn: z.ZodDefault<z.ZodBoolean>;
                token: z.ZodOptional<z.ZodString>;
            }, "frontCameraOptIn" | "token">, "strip", z.ZodTypeAny, {
                id: string;
                name: string;
                isHost: boolean;
                joinedAt: number;
            }, {
                id: string;
                name: string;
                isHost: boolean;
                joinedAt: number;
            }>, "many">;
            phase: z.ZodEnum<["lobby", "scan", "play", "ended"]>;
            createdAt: z.ZodNumber;
            anchorMapVersion: z.ZodDefault<z.ZodNumber>;
            anchorMap: z.ZodOptional<z.ZodObject<{
                version: z.ZodNumber;
                anchors: z.ZodArray<z.ZodObject<{
                    id: z.ZodString;
                    type: z.ZodEnum<["door", "window", "mirror", "vent", "corner"]>;
                    name: z.ZodString;
                    position: z.ZodObject<{
                        x: z.ZodNumber;
                        y: z.ZodNumber;
                        z: z.ZodNumber;
                    }, "strip", z.ZodTypeAny, {
                        x: number;
                        y: number;
                        z: number;
                    }, {
                        x: number;
                        y: number;
                        z: number;
                    }>;
                    rotation: z.ZodObject<{
                        x: z.ZodNumber;
                        y: z.ZodNumber;
                        z: z.ZodNumber;
                        w: z.ZodNumber;
                    }, "strip", z.ZodTypeAny, {
                        x: number;
                        y: number;
                        z: number;
                        w: number;
                    }, {
                        x: number;
                        y: number;
                        z: number;
                        w: number;
                    }>;
                    scale: z.ZodDefault<z.ZodObject<{
                        x: z.ZodNumber;
                        y: z.ZodNumber;
                        z: z.ZodNumber;
                    }, "strip", z.ZodTypeAny, {
                        x: number;
                        y: number;
                        z: number;
                    }, {
                        x: number;
                        y: number;
                        z: number;
                    }>>;
                    trackableId: z.ZodOptional<z.ZodString>;
                }, "strip", z.ZodTypeAny, {
                    type: "door" | "window" | "mirror" | "vent" | "corner";
                    id: string;
                    name: string;
                    position: {
                        x: number;
                        y: number;
                        z: number;
                    };
                    rotation: {
                        x: number;
                        y: number;
                        z: number;
                        w: number;
                    };
                    scale: {
                        x: number;
                        y: number;
                        z: number;
                    };
                    trackableId?: string | undefined;
                }, {
                    type: "door" | "window" | "mirror" | "vent" | "corner";
                    id: string;
                    name: string;
                    position: {
                        x: number;
                        y: number;
                        z: number;
                    };
                    rotation: {
                        x: number;
                        y: number;
                        z: number;
                        w: number;
                    };
                    scale?: {
                        x: number;
                        y: number;
                        z: number;
                    } | undefined;
                    trackableId?: string | undefined;
                }>, "many">;
                roomDimensions: z.ZodOptional<z.ZodObject<{
                    width: z.ZodNumber;
                    height: z.ZodNumber;
                    depth: z.ZodNumber;
                }, "strip", z.ZodTypeAny, {
                    width: number;
                    height: number;
                    depth: number;
                }, {
                    width: number;
                    height: number;
                    depth: number;
                }>>;
            }, "strip", z.ZodTypeAny, {
                version: number;
                anchors: {
                    type: "door" | "window" | "mirror" | "vent" | "corner";
                    id: string;
                    name: string;
                    position: {
                        x: number;
                        y: number;
                        z: number;
                    };
                    rotation: {
                        x: number;
                        y: number;
                        z: number;
                        w: number;
                    };
                    scale: {
                        x: number;
                        y: number;
                        z: number;
                    };
                    trackableId?: string | undefined;
                }[];
                roomDimensions?: {
                    width: number;
                    height: number;
                    depth: number;
                } | undefined;
            }, {
                version: number;
                anchors: {
                    type: "door" | "window" | "mirror" | "vent" | "corner";
                    id: string;
                    name: string;
                    position: {
                        x: number;
                        y: number;
                        z: number;
                    };
                    rotation: {
                        x: number;
                        y: number;
                        z: number;
                        w: number;
                    };
                    scale?: {
                        x: number;
                        y: number;
                        z: number;
                    } | undefined;
                    trackableId?: string | undefined;
                }[];
                roomDimensions?: {
                    width: number;
                    height: number;
                    depth: number;
                } | undefined;
            }>>;
            hostKind: z.ZodOptional<z.ZodLiteral<"desktop">>;
        }, "strip", z.ZodTypeAny, {
            id: string;
            hostId: string;
            players: {
                id: string;
                name: string;
                isHost: boolean;
                joinedAt: number;
            }[];
            phase: "lobby" | "scan" | "play" | "ended";
            createdAt: number;
            anchorMapVersion: number;
            anchorMap?: {
                version: number;
                anchors: {
                    type: "door" | "window" | "mirror" | "vent" | "corner";
                    id: string;
                    name: string;
                    position: {
                        x: number;
                        y: number;
                        z: number;
                    };
                    rotation: {
                        x: number;
                        y: number;
                        z: number;
                        w: number;
                    };
                    scale: {
                        x: number;
                        y: number;
                        z: number;
                    };
                    trackableId?: string | undefined;
                }[];
                roomDimensions?: {
                    width: number;
                    height: number;
                    depth: number;
                } | undefined;
            } | undefined;
            hostKind?: "desktop" | undefined;
        }, {
            id: string;
            hostId: string;
            players: {
                id: string;
                name: string;
                isHost: boolean;
                joinedAt: number;
            }[];
            phase: "lobby" | "scan" | "play" | "ended";
            createdAt: number;
            anchorMapVersion?: number | undefined;
            anchorMap?: {
                version: number;
                anchors: {
                    type: "door" | "window" | "mirror" | "vent" | "corner";
                    id: string;
                    name: string;
                    position: {
                        x: number;
                        y: number;
                        z: number;
                    };
                    rotation: {
                        x: number;
                        y: number;
                        z: number;
                        w: number;
                    };
                    scale?: {
                        x: number;
                        y: number;
                        z: number;
                    } | undefined;
                    trackableId?: string | undefined;
                }[];
                roomDimensions?: {
                    width: number;
                    height: number;
                    depth: number;
                } | undefined;
            } | undefined;
            hostKind?: "desktop" | undefined;
        }>>;
        hostPlayer: z.ZodOptional<z.ZodObject<Omit<{
            id: z.ZodString;
            name: z.ZodString;
            isHost: z.ZodBoolean;
            joinedAt: z.ZodNumber;
            frontCameraOptIn: z.ZodDefault<z.ZodBoolean>;
            token: z.ZodOptional<z.ZodString>;
        }, "frontCameraOptIn" | "token">, "strip", z.ZodTypeAny, {
            id: string;
            name: string;
            isHost: boolean;
            joinedAt: number;
        }, {
            id: string;
            name: string;
            isHost: boolean;
            joinedAt: number;
        }>>;
        partyId: z.ZodOptional<z.ZodString>;
        error: z.ZodOptional<z.ZodString>;
    }, "strip", z.ZodTypeAny, {
        ok: boolean;
        room?: {
            id: string;
            hostId: string;
            players: {
                id: string;
                name: string;
                isHost: boolean;
                joinedAt: number;
            }[];
            phase: "lobby" | "scan" | "play" | "ended";
            createdAt: number;
            anchorMapVersion: number;
            anchorMap?: {
                version: number;
                anchors: {
                    type: "door" | "window" | "mirror" | "vent" | "corner";
                    id: string;
                    name: string;
                    position: {
                        x: number;
                        y: number;
                        z: number;
                    };
                    rotation: {
                        x: number;
                        y: number;
                        z: number;
                        w: number;
                    };
                    scale: {
                        x: number;
                        y: number;
                        z: number;
                    };
                    trackableId?: string | undefined;
                }[];
                roomDimensions?: {
                    width: number;
                    height: number;
                    depth: number;
                } | undefined;
            } | undefined;
            hostKind?: "desktop" | undefined;
        } | undefined;
        hostPlayer?: {
            id: string;
            name: string;
            isHost: boolean;
            joinedAt: number;
        } | undefined;
        partyId?: string | undefined;
        error?: string | undefined;
    }, {
        ok: boolean;
        room?: {
            id: string;
            hostId: string;
            players: {
                id: string;
                name: string;
                isHost: boolean;
                joinedAt: number;
            }[];
            phase: "lobby" | "scan" | "play" | "ended";
            createdAt: number;
            anchorMapVersion?: number | undefined;
            anchorMap?: {
                version: number;
                anchors: {
                    type: "door" | "window" | "mirror" | "vent" | "corner";
                    id: string;
                    name: string;
                    position: {
                        x: number;
                        y: number;
                        z: number;
                    };
                    rotation: {
                        x: number;
                        y: number;
                        z: number;
                        w: number;
                    };
                    scale?: {
                        x: number;
                        y: number;
                        z: number;
                    } | undefined;
                    trackableId?: string | undefined;
                }[];
                roomDimensions?: {
                    width: number;
                    height: number;
                    depth: number;
                } | undefined;
            } | undefined;
            hostKind?: "desktop" | undefined;
        } | undefined;
        hostPlayer?: {
            id: string;
            name: string;
            isHost: boolean;
            joinedAt: number;
        } | undefined;
        partyId?: string | undefined;
        error?: string | undefined;
    }>;
    readonly joined: z.ZodObject<{
        ok: z.ZodBoolean;
        playerId: z.ZodOptional<z.ZodString>;
        token: z.ZodOptional<z.ZodString>;
        room: z.ZodOptional<z.ZodObject<{
            id: z.ZodString;
            hostId: z.ZodString;
            players: z.ZodArray<z.ZodObject<Omit<{
                id: z.ZodString;
                name: z.ZodString;
                isHost: z.ZodBoolean;
                joinedAt: z.ZodNumber;
                frontCameraOptIn: z.ZodDefault<z.ZodBoolean>;
                token: z.ZodOptional<z.ZodString>;
            }, "frontCameraOptIn" | "token">, "strip", z.ZodTypeAny, {
                id: string;
                name: string;
                isHost: boolean;
                joinedAt: number;
            }, {
                id: string;
                name: string;
                isHost: boolean;
                joinedAt: number;
            }>, "many">;
            phase: z.ZodEnum<["lobby", "scan", "play", "ended"]>;
            createdAt: z.ZodNumber;
            anchorMapVersion: z.ZodDefault<z.ZodNumber>;
            anchorMap: z.ZodOptional<z.ZodObject<{
                version: z.ZodNumber;
                anchors: z.ZodArray<z.ZodObject<{
                    id: z.ZodString;
                    type: z.ZodEnum<["door", "window", "mirror", "vent", "corner"]>;
                    name: z.ZodString;
                    position: z.ZodObject<{
                        x: z.ZodNumber;
                        y: z.ZodNumber;
                        z: z.ZodNumber;
                    }, "strip", z.ZodTypeAny, {
                        x: number;
                        y: number;
                        z: number;
                    }, {
                        x: number;
                        y: number;
                        z: number;
                    }>;
                    rotation: z.ZodObject<{
                        x: z.ZodNumber;
                        y: z.ZodNumber;
                        z: z.ZodNumber;
                        w: z.ZodNumber;
                    }, "strip", z.ZodTypeAny, {
                        x: number;
                        y: number;
                        z: number;
                        w: number;
                    }, {
                        x: number;
                        y: number;
                        z: number;
                        w: number;
                    }>;
                    scale: z.ZodDefault<z.ZodObject<{
                        x: z.ZodNumber;
                        y: z.ZodNumber;
                        z: z.ZodNumber;
                    }, "strip", z.ZodTypeAny, {
                        x: number;
                        y: number;
                        z: number;
                    }, {
                        x: number;
                        y: number;
                        z: number;
                    }>>;
                    trackableId: z.ZodOptional<z.ZodString>;
                }, "strip", z.ZodTypeAny, {
                    type: "door" | "window" | "mirror" | "vent" | "corner";
                    id: string;
                    name: string;
                    position: {
                        x: number;
                        y: number;
                        z: number;
                    };
                    rotation: {
                        x: number;
                        y: number;
                        z: number;
                        w: number;
                    };
                    scale: {
                        x: number;
                        y: number;
                        z: number;
                    };
                    trackableId?: string | undefined;
                }, {
                    type: "door" | "window" | "mirror" | "vent" | "corner";
                    id: string;
                    name: string;
                    position: {
                        x: number;
                        y: number;
                        z: number;
                    };
                    rotation: {
                        x: number;
                        y: number;
                        z: number;
                        w: number;
                    };
                    scale?: {
                        x: number;
                        y: number;
                        z: number;
                    } | undefined;
                    trackableId?: string | undefined;
                }>, "many">;
                roomDimensions: z.ZodOptional<z.ZodObject<{
                    width: z.ZodNumber;
                    height: z.ZodNumber;
                    depth: z.ZodNumber;
                }, "strip", z.ZodTypeAny, {
                    width: number;
                    height: number;
                    depth: number;
                }, {
                    width: number;
                    height: number;
                    depth: number;
                }>>;
            }, "strip", z.ZodTypeAny, {
                version: number;
                anchors: {
                    type: "door" | "window" | "mirror" | "vent" | "corner";
                    id: string;
                    name: string;
                    position: {
                        x: number;
                        y: number;
                        z: number;
                    };
                    rotation: {
                        x: number;
                        y: number;
                        z: number;
                        w: number;
                    };
                    scale: {
                        x: number;
                        y: number;
                        z: number;
                    };
                    trackableId?: string | undefined;
                }[];
                roomDimensions?: {
                    width: number;
                    height: number;
                    depth: number;
                } | undefined;
            }, {
                version: number;
                anchors: {
                    type: "door" | "window" | "mirror" | "vent" | "corner";
                    id: string;
                    name: string;
                    position: {
                        x: number;
                        y: number;
                        z: number;
                    };
                    rotation: {
                        x: number;
                        y: number;
                        z: number;
                        w: number;
                    };
                    scale?: {
                        x: number;
                        y: number;
                        z: number;
                    } | undefined;
                    trackableId?: string | undefined;
                }[];
                roomDimensions?: {
                    width: number;
                    height: number;
                    depth: number;
                } | undefined;
            }>>;
            hostKind: z.ZodOptional<z.ZodLiteral<"desktop">>;
        }, "strip", z.ZodTypeAny, {
            id: string;
            hostId: string;
            players: {
                id: string;
                name: string;
                isHost: boolean;
                joinedAt: number;
            }[];
            phase: "lobby" | "scan" | "play" | "ended";
            createdAt: number;
            anchorMapVersion: number;
            anchorMap?: {
                version: number;
                anchors: {
                    type: "door" | "window" | "mirror" | "vent" | "corner";
                    id: string;
                    name: string;
                    position: {
                        x: number;
                        y: number;
                        z: number;
                    };
                    rotation: {
                        x: number;
                        y: number;
                        z: number;
                        w: number;
                    };
                    scale: {
                        x: number;
                        y: number;
                        z: number;
                    };
                    trackableId?: string | undefined;
                }[];
                roomDimensions?: {
                    width: number;
                    height: number;
                    depth: number;
                } | undefined;
            } | undefined;
            hostKind?: "desktop" | undefined;
        }, {
            id: string;
            hostId: string;
            players: {
                id: string;
                name: string;
                isHost: boolean;
                joinedAt: number;
            }[];
            phase: "lobby" | "scan" | "play" | "ended";
            createdAt: number;
            anchorMapVersion?: number | undefined;
            anchorMap?: {
                version: number;
                anchors: {
                    type: "door" | "window" | "mirror" | "vent" | "corner";
                    id: string;
                    name: string;
                    position: {
                        x: number;
                        y: number;
                        z: number;
                    };
                    rotation: {
                        x: number;
                        y: number;
                        z: number;
                        w: number;
                    };
                    scale?: {
                        x: number;
                        y: number;
                        z: number;
                    } | undefined;
                    trackableId?: string | undefined;
                }[];
                roomDimensions?: {
                    width: number;
                    height: number;
                    depth: number;
                } | undefined;
            } | undefined;
            hostKind?: "desktop" | undefined;
        }>>;
        error: z.ZodOptional<z.ZodString>;
    }, "strip", z.ZodTypeAny, {
        ok: boolean;
        token?: string | undefined;
        room?: {
            id: string;
            hostId: string;
            players: {
                id: string;
                name: string;
                isHost: boolean;
                joinedAt: number;
            }[];
            phase: "lobby" | "scan" | "play" | "ended";
            createdAt: number;
            anchorMapVersion: number;
            anchorMap?: {
                version: number;
                anchors: {
                    type: "door" | "window" | "mirror" | "vent" | "corner";
                    id: string;
                    name: string;
                    position: {
                        x: number;
                        y: number;
                        z: number;
                    };
                    rotation: {
                        x: number;
                        y: number;
                        z: number;
                        w: number;
                    };
                    scale: {
                        x: number;
                        y: number;
                        z: number;
                    };
                    trackableId?: string | undefined;
                }[];
                roomDimensions?: {
                    width: number;
                    height: number;
                    depth: number;
                } | undefined;
            } | undefined;
            hostKind?: "desktop" | undefined;
        } | undefined;
        error?: string | undefined;
        playerId?: string | undefined;
    }, {
        ok: boolean;
        token?: string | undefined;
        room?: {
            id: string;
            hostId: string;
            players: {
                id: string;
                name: string;
                isHost: boolean;
                joinedAt: number;
            }[];
            phase: "lobby" | "scan" | "play" | "ended";
            createdAt: number;
            anchorMapVersion?: number | undefined;
            anchorMap?: {
                version: number;
                anchors: {
                    type: "door" | "window" | "mirror" | "vent" | "corner";
                    id: string;
                    name: string;
                    position: {
                        x: number;
                        y: number;
                        z: number;
                    };
                    rotation: {
                        x: number;
                        y: number;
                        z: number;
                        w: number;
                    };
                    scale?: {
                        x: number;
                        y: number;
                        z: number;
                    } | undefined;
                    trackableId?: string | undefined;
                }[];
                roomDimensions?: {
                    width: number;
                    height: number;
                    depth: number;
                } | undefined;
            } | undefined;
            hostKind?: "desktop" | undefined;
        } | undefined;
        error?: string | undefined;
        playerId?: string | undefined;
    }>;
    readonly reconnected: z.ZodObject<{
        ok: z.ZodBoolean;
        playerId: z.ZodOptional<z.ZodString>;
        room: z.ZodOptional<z.ZodObject<{
            id: z.ZodString;
            hostId: z.ZodString;
            players: z.ZodArray<z.ZodObject<Omit<{
                id: z.ZodString;
                name: z.ZodString;
                isHost: z.ZodBoolean;
                joinedAt: z.ZodNumber;
                frontCameraOptIn: z.ZodDefault<z.ZodBoolean>;
                token: z.ZodOptional<z.ZodString>;
            }, "frontCameraOptIn" | "token">, "strip", z.ZodTypeAny, {
                id: string;
                name: string;
                isHost: boolean;
                joinedAt: number;
            }, {
                id: string;
                name: string;
                isHost: boolean;
                joinedAt: number;
            }>, "many">;
            phase: z.ZodEnum<["lobby", "scan", "play", "ended"]>;
            createdAt: z.ZodNumber;
            anchorMapVersion: z.ZodDefault<z.ZodNumber>;
            anchorMap: z.ZodOptional<z.ZodObject<{
                version: z.ZodNumber;
                anchors: z.ZodArray<z.ZodObject<{
                    id: z.ZodString;
                    type: z.ZodEnum<["door", "window", "mirror", "vent", "corner"]>;
                    name: z.ZodString;
                    position: z.ZodObject<{
                        x: z.ZodNumber;
                        y: z.ZodNumber;
                        z: z.ZodNumber;
                    }, "strip", z.ZodTypeAny, {
                        x: number;
                        y: number;
                        z: number;
                    }, {
                        x: number;
                        y: number;
                        z: number;
                    }>;
                    rotation: z.ZodObject<{
                        x: z.ZodNumber;
                        y: z.ZodNumber;
                        z: z.ZodNumber;
                        w: z.ZodNumber;
                    }, "strip", z.ZodTypeAny, {
                        x: number;
                        y: number;
                        z: number;
                        w: number;
                    }, {
                        x: number;
                        y: number;
                        z: number;
                        w: number;
                    }>;
                    scale: z.ZodDefault<z.ZodObject<{
                        x: z.ZodNumber;
                        y: z.ZodNumber;
                        z: z.ZodNumber;
                    }, "strip", z.ZodTypeAny, {
                        x: number;
                        y: number;
                        z: number;
                    }, {
                        x: number;
                        y: number;
                        z: number;
                    }>>;
                    trackableId: z.ZodOptional<z.ZodString>;
                }, "strip", z.ZodTypeAny, {
                    type: "door" | "window" | "mirror" | "vent" | "corner";
                    id: string;
                    name: string;
                    position: {
                        x: number;
                        y: number;
                        z: number;
                    };
                    rotation: {
                        x: number;
                        y: number;
                        z: number;
                        w: number;
                    };
                    scale: {
                        x: number;
                        y: number;
                        z: number;
                    };
                    trackableId?: string | undefined;
                }, {
                    type: "door" | "window" | "mirror" | "vent" | "corner";
                    id: string;
                    name: string;
                    position: {
                        x: number;
                        y: number;
                        z: number;
                    };
                    rotation: {
                        x: number;
                        y: number;
                        z: number;
                        w: number;
                    };
                    scale?: {
                        x: number;
                        y: number;
                        z: number;
                    } | undefined;
                    trackableId?: string | undefined;
                }>, "many">;
                roomDimensions: z.ZodOptional<z.ZodObject<{
                    width: z.ZodNumber;
                    height: z.ZodNumber;
                    depth: z.ZodNumber;
                }, "strip", z.ZodTypeAny, {
                    width: number;
                    height: number;
                    depth: number;
                }, {
                    width: number;
                    height: number;
                    depth: number;
                }>>;
            }, "strip", z.ZodTypeAny, {
                version: number;
                anchors: {
                    type: "door" | "window" | "mirror" | "vent" | "corner";
                    id: string;
                    name: string;
                    position: {
                        x: number;
                        y: number;
                        z: number;
                    };
                    rotation: {
                        x: number;
                        y: number;
                        z: number;
                        w: number;
                    };
                    scale: {
                        x: number;
                        y: number;
                        z: number;
                    };
                    trackableId?: string | undefined;
                }[];
                roomDimensions?: {
                    width: number;
                    height: number;
                    depth: number;
                } | undefined;
            }, {
                version: number;
                anchors: {
                    type: "door" | "window" | "mirror" | "vent" | "corner";
                    id: string;
                    name: string;
                    position: {
                        x: number;
                        y: number;
                        z: number;
                    };
                    rotation: {
                        x: number;
                        y: number;
                        z: number;
                        w: number;
                    };
                    scale?: {
                        x: number;
                        y: number;
                        z: number;
                    } | undefined;
                    trackableId?: string | undefined;
                }[];
                roomDimensions?: {
                    width: number;
                    height: number;
                    depth: number;
                } | undefined;
            }>>;
            hostKind: z.ZodOptional<z.ZodLiteral<"desktop">>;
        }, "strip", z.ZodTypeAny, {
            id: string;
            hostId: string;
            players: {
                id: string;
                name: string;
                isHost: boolean;
                joinedAt: number;
            }[];
            phase: "lobby" | "scan" | "play" | "ended";
            createdAt: number;
            anchorMapVersion: number;
            anchorMap?: {
                version: number;
                anchors: {
                    type: "door" | "window" | "mirror" | "vent" | "corner";
                    id: string;
                    name: string;
                    position: {
                        x: number;
                        y: number;
                        z: number;
                    };
                    rotation: {
                        x: number;
                        y: number;
                        z: number;
                        w: number;
                    };
                    scale: {
                        x: number;
                        y: number;
                        z: number;
                    };
                    trackableId?: string | undefined;
                }[];
                roomDimensions?: {
                    width: number;
                    height: number;
                    depth: number;
                } | undefined;
            } | undefined;
            hostKind?: "desktop" | undefined;
        }, {
            id: string;
            hostId: string;
            players: {
                id: string;
                name: string;
                isHost: boolean;
                joinedAt: number;
            }[];
            phase: "lobby" | "scan" | "play" | "ended";
            createdAt: number;
            anchorMapVersion?: number | undefined;
            anchorMap?: {
                version: number;
                anchors: {
                    type: "door" | "window" | "mirror" | "vent" | "corner";
                    id: string;
                    name: string;
                    position: {
                        x: number;
                        y: number;
                        z: number;
                    };
                    rotation: {
                        x: number;
                        y: number;
                        z: number;
                        w: number;
                    };
                    scale?: {
                        x: number;
                        y: number;
                        z: number;
                    } | undefined;
                    trackableId?: string | undefined;
                }[];
                roomDimensions?: {
                    width: number;
                    height: number;
                    depth: number;
                } | undefined;
            } | undefined;
            hostKind?: "desktop" | undefined;
        }>>;
        privateView: z.ZodOptional<z.ZodUnknown>;
        error: z.ZodOptional<z.ZodString>;
    }, "strip", z.ZodTypeAny, {
        ok: boolean;
        room?: {
            id: string;
            hostId: string;
            players: {
                id: string;
                name: string;
                isHost: boolean;
                joinedAt: number;
            }[];
            phase: "lobby" | "scan" | "play" | "ended";
            createdAt: number;
            anchorMapVersion: number;
            anchorMap?: {
                version: number;
                anchors: {
                    type: "door" | "window" | "mirror" | "vent" | "corner";
                    id: string;
                    name: string;
                    position: {
                        x: number;
                        y: number;
                        z: number;
                    };
                    rotation: {
                        x: number;
                        y: number;
                        z: number;
                        w: number;
                    };
                    scale: {
                        x: number;
                        y: number;
                        z: number;
                    };
                    trackableId?: string | undefined;
                }[];
                roomDimensions?: {
                    width: number;
                    height: number;
                    depth: number;
                } | undefined;
            } | undefined;
            hostKind?: "desktop" | undefined;
        } | undefined;
        error?: string | undefined;
        playerId?: string | undefined;
        privateView?: unknown;
    }, {
        ok: boolean;
        room?: {
            id: string;
            hostId: string;
            players: {
                id: string;
                name: string;
                isHost: boolean;
                joinedAt: number;
            }[];
            phase: "lobby" | "scan" | "play" | "ended";
            createdAt: number;
            anchorMapVersion?: number | undefined;
            anchorMap?: {
                version: number;
                anchors: {
                    type: "door" | "window" | "mirror" | "vent" | "corner";
                    id: string;
                    name: string;
                    position: {
                        x: number;
                        y: number;
                        z: number;
                    };
                    rotation: {
                        x: number;
                        y: number;
                        z: number;
                        w: number;
                    };
                    scale?: {
                        x: number;
                        y: number;
                        z: number;
                    } | undefined;
                    trackableId?: string | undefined;
                }[];
                roomDimensions?: {
                    width: number;
                    height: number;
                    depth: number;
                } | undefined;
            } | undefined;
            hostKind?: "desktop" | undefined;
        } | undefined;
        error?: string | undefined;
        playerId?: string | undefined;
        privateView?: unknown;
    }>;
    readonly playerJoined: z.ZodObject<Omit<{
        id: z.ZodString;
        name: z.ZodString;
        isHost: z.ZodBoolean;
        joinedAt: z.ZodNumber;
        frontCameraOptIn: z.ZodDefault<z.ZodBoolean>;
        token: z.ZodOptional<z.ZodString>;
    }, "frontCameraOptIn" | "token">, "strip", z.ZodTypeAny, {
        id: string;
        name: string;
        isHost: boolean;
        joinedAt: number;
    }, {
        id: string;
        name: string;
        isHost: boolean;
        joinedAt: number;
    }>;
    readonly playerLeft: z.ZodObject<{
        playerId: z.ZodString;
    }, "strip", z.ZodTypeAny, {
        playerId: string;
    }, {
        playerId: string;
    }>;
    readonly roomState: z.ZodObject<{
        id: z.ZodString;
        hostId: z.ZodString;
        players: z.ZodArray<z.ZodObject<Omit<{
            id: z.ZodString;
            name: z.ZodString;
            isHost: z.ZodBoolean;
            joinedAt: z.ZodNumber;
            frontCameraOptIn: z.ZodDefault<z.ZodBoolean>;
            token: z.ZodOptional<z.ZodString>;
        }, "frontCameraOptIn" | "token">, "strip", z.ZodTypeAny, {
            id: string;
            name: string;
            isHost: boolean;
            joinedAt: number;
        }, {
            id: string;
            name: string;
            isHost: boolean;
            joinedAt: number;
        }>, "many">;
        phase: z.ZodEnum<["lobby", "scan", "play", "ended"]>;
        createdAt: z.ZodNumber;
        anchorMapVersion: z.ZodDefault<z.ZodNumber>;
        anchorMap: z.ZodOptional<z.ZodObject<{
            version: z.ZodNumber;
            anchors: z.ZodArray<z.ZodObject<{
                id: z.ZodString;
                type: z.ZodEnum<["door", "window", "mirror", "vent", "corner"]>;
                name: z.ZodString;
                position: z.ZodObject<{
                    x: z.ZodNumber;
                    y: z.ZodNumber;
                    z: z.ZodNumber;
                }, "strip", z.ZodTypeAny, {
                    x: number;
                    y: number;
                    z: number;
                }, {
                    x: number;
                    y: number;
                    z: number;
                }>;
                rotation: z.ZodObject<{
                    x: z.ZodNumber;
                    y: z.ZodNumber;
                    z: z.ZodNumber;
                    w: z.ZodNumber;
                }, "strip", z.ZodTypeAny, {
                    x: number;
                    y: number;
                    z: number;
                    w: number;
                }, {
                    x: number;
                    y: number;
                    z: number;
                    w: number;
                }>;
                scale: z.ZodDefault<z.ZodObject<{
                    x: z.ZodNumber;
                    y: z.ZodNumber;
                    z: z.ZodNumber;
                }, "strip", z.ZodTypeAny, {
                    x: number;
                    y: number;
                    z: number;
                }, {
                    x: number;
                    y: number;
                    z: number;
                }>>;
                trackableId: z.ZodOptional<z.ZodString>;
            }, "strip", z.ZodTypeAny, {
                type: "door" | "window" | "mirror" | "vent" | "corner";
                id: string;
                name: string;
                position: {
                    x: number;
                    y: number;
                    z: number;
                };
                rotation: {
                    x: number;
                    y: number;
                    z: number;
                    w: number;
                };
                scale: {
                    x: number;
                    y: number;
                    z: number;
                };
                trackableId?: string | undefined;
            }, {
                type: "door" | "window" | "mirror" | "vent" | "corner";
                id: string;
                name: string;
                position: {
                    x: number;
                    y: number;
                    z: number;
                };
                rotation: {
                    x: number;
                    y: number;
                    z: number;
                    w: number;
                };
                scale?: {
                    x: number;
                    y: number;
                    z: number;
                } | undefined;
                trackableId?: string | undefined;
            }>, "many">;
            roomDimensions: z.ZodOptional<z.ZodObject<{
                width: z.ZodNumber;
                height: z.ZodNumber;
                depth: z.ZodNumber;
            }, "strip", z.ZodTypeAny, {
                width: number;
                height: number;
                depth: number;
            }, {
                width: number;
                height: number;
                depth: number;
            }>>;
        }, "strip", z.ZodTypeAny, {
            version: number;
            anchors: {
                type: "door" | "window" | "mirror" | "vent" | "corner";
                id: string;
                name: string;
                position: {
                    x: number;
                    y: number;
                    z: number;
                };
                rotation: {
                    x: number;
                    y: number;
                    z: number;
                    w: number;
                };
                scale: {
                    x: number;
                    y: number;
                    z: number;
                };
                trackableId?: string | undefined;
            }[];
            roomDimensions?: {
                width: number;
                height: number;
                depth: number;
            } | undefined;
        }, {
            version: number;
            anchors: {
                type: "door" | "window" | "mirror" | "vent" | "corner";
                id: string;
                name: string;
                position: {
                    x: number;
                    y: number;
                    z: number;
                };
                rotation: {
                    x: number;
                    y: number;
                    z: number;
                    w: number;
                };
                scale?: {
                    x: number;
                    y: number;
                    z: number;
                } | undefined;
                trackableId?: string | undefined;
            }[];
            roomDimensions?: {
                width: number;
                height: number;
                depth: number;
            } | undefined;
        }>>;
        hostKind: z.ZodOptional<z.ZodLiteral<"desktop">>;
    }, "strip", z.ZodTypeAny, {
        id: string;
        hostId: string;
        players: {
            id: string;
            name: string;
            isHost: boolean;
            joinedAt: number;
        }[];
        phase: "lobby" | "scan" | "play" | "ended";
        createdAt: number;
        anchorMapVersion: number;
        anchorMap?: {
            version: number;
            anchors: {
                type: "door" | "window" | "mirror" | "vent" | "corner";
                id: string;
                name: string;
                position: {
                    x: number;
                    y: number;
                    z: number;
                };
                rotation: {
                    x: number;
                    y: number;
                    z: number;
                    w: number;
                };
                scale: {
                    x: number;
                    y: number;
                    z: number;
                };
                trackableId?: string | undefined;
            }[];
            roomDimensions?: {
                width: number;
                height: number;
                depth: number;
            } | undefined;
        } | undefined;
        hostKind?: "desktop" | undefined;
    }, {
        id: string;
        hostId: string;
        players: {
            id: string;
            name: string;
            isHost: boolean;
            joinedAt: number;
        }[];
        phase: "lobby" | "scan" | "play" | "ended";
        createdAt: number;
        anchorMapVersion?: number | undefined;
        anchorMap?: {
            version: number;
            anchors: {
                type: "door" | "window" | "mirror" | "vent" | "corner";
                id: string;
                name: string;
                position: {
                    x: number;
                    y: number;
                    z: number;
                };
                rotation: {
                    x: number;
                    y: number;
                    z: number;
                    w: number;
                };
                scale?: {
                    x: number;
                    y: number;
                    z: number;
                } | undefined;
                trackableId?: string | undefined;
            }[];
            roomDimensions?: {
                width: number;
                height: number;
                depth: number;
            } | undefined;
        } | undefined;
        hostKind?: "desktop" | undefined;
    }>;
    readonly phaseChanged: z.ZodObject<{
        from: z.ZodEnum<["lobby", "scan", "play", "ended"]>;
        to: z.ZodEnum<["lobby", "scan", "play", "ended"]>;
        timestamp: z.ZodNumber;
    }, "strip", z.ZodTypeAny, {
        timestamp: number;
        from: "lobby" | "scan" | "play" | "ended";
        to: "lobby" | "scan" | "play" | "ended";
    }, {
        timestamp: number;
        from: "lobby" | "scan" | "play" | "ended";
        to: "lobby" | "scan" | "play" | "ended";
    }>;
    readonly anchorMapUpdate: z.ZodObject<{
        version: z.ZodNumber;
        anchors: z.ZodArray<z.ZodObject<{
            id: z.ZodString;
            type: z.ZodEnum<["door", "window", "mirror", "vent", "corner"]>;
            name: z.ZodString;
            position: z.ZodObject<{
                x: z.ZodNumber;
                y: z.ZodNumber;
                z: z.ZodNumber;
            }, "strip", z.ZodTypeAny, {
                x: number;
                y: number;
                z: number;
            }, {
                x: number;
                y: number;
                z: number;
            }>;
            rotation: z.ZodObject<{
                x: z.ZodNumber;
                y: z.ZodNumber;
                z: z.ZodNumber;
                w: z.ZodNumber;
            }, "strip", z.ZodTypeAny, {
                x: number;
                y: number;
                z: number;
                w: number;
            }, {
                x: number;
                y: number;
                z: number;
                w: number;
            }>;
            scale: z.ZodDefault<z.ZodObject<{
                x: z.ZodNumber;
                y: z.ZodNumber;
                z: z.ZodNumber;
            }, "strip", z.ZodTypeAny, {
                x: number;
                y: number;
                z: number;
            }, {
                x: number;
                y: number;
                z: number;
            }>>;
            trackableId: z.ZodOptional<z.ZodString>;
        }, "strip", z.ZodTypeAny, {
            type: "door" | "window" | "mirror" | "vent" | "corner";
            id: string;
            name: string;
            position: {
                x: number;
                y: number;
                z: number;
            };
            rotation: {
                x: number;
                y: number;
                z: number;
                w: number;
            };
            scale: {
                x: number;
                y: number;
                z: number;
            };
            trackableId?: string | undefined;
        }, {
            type: "door" | "window" | "mirror" | "vent" | "corner";
            id: string;
            name: string;
            position: {
                x: number;
                y: number;
                z: number;
            };
            rotation: {
                x: number;
                y: number;
                z: number;
                w: number;
            };
            scale?: {
                x: number;
                y: number;
                z: number;
            } | undefined;
            trackableId?: string | undefined;
        }>, "many">;
        roomDimensions: z.ZodOptional<z.ZodObject<{
            width: z.ZodNumber;
            height: z.ZodNumber;
            depth: z.ZodNumber;
        }, "strip", z.ZodTypeAny, {
            width: number;
            height: number;
            depth: number;
        }, {
            width: number;
            height: number;
            depth: number;
        }>>;
    }, "strip", z.ZodTypeAny, {
        version: number;
        anchors: {
            type: "door" | "window" | "mirror" | "vent" | "corner";
            id: string;
            name: string;
            position: {
                x: number;
                y: number;
                z: number;
            };
            rotation: {
                x: number;
                y: number;
                z: number;
                w: number;
            };
            scale: {
                x: number;
                y: number;
                z: number;
            };
            trackableId?: string | undefined;
        }[];
        roomDimensions?: {
            width: number;
            height: number;
            depth: number;
        } | undefined;
    }, {
        version: number;
        anchors: {
            type: "door" | "window" | "mirror" | "vent" | "corner";
            id: string;
            name: string;
            position: {
                x: number;
                y: number;
                z: number;
            };
            rotation: {
                x: number;
                y: number;
                z: number;
                w: number;
            };
            scale?: {
                x: number;
                y: number;
                z: number;
            } | undefined;
            trackableId?: string | undefined;
        }[];
        roomDimensions?: {
            width: number;
            height: number;
            depth: number;
        } | undefined;
    }>;
    readonly allStop: z.ZodObject<{
        reason: z.ZodString;
        triggeredBy: z.ZodString;
        timestamp: z.ZodNumber;
    }, "strip", z.ZodTypeAny, {
        reason: string;
        triggeredBy: string;
        timestamp: number;
    }, {
        reason: string;
        triggeredBy: string;
        timestamp: number;
    }>;
    readonly error: z.ZodObject<{
        code: z.ZodString;
        message: z.ZodString;
    }, "strip", z.ZodTypeAny, {
        code: string;
        message: string;
    }, {
        code: string;
        message: string;
    }>;
    readonly privateView: z.ZodObject<{
        playerId: z.ZodString;
        visibleAnchors: z.ZodArray<z.ZodObject<{
            id: z.ZodString;
            type: z.ZodEnum<["door", "window", "mirror", "vent", "corner"]>;
            name: z.ZodString;
            position: z.ZodObject<{
                x: z.ZodNumber;
                y: z.ZodNumber;
                z: z.ZodNumber;
            }, "strip", z.ZodTypeAny, {
                x: number;
                y: number;
                z: number;
            }, {
                x: number;
                y: number;
                z: number;
            }>;
            rotation: z.ZodObject<{
                x: z.ZodNumber;
                y: z.ZodNumber;
                z: z.ZodNumber;
                w: z.ZodNumber;
            }, "strip", z.ZodTypeAny, {
                x: number;
                y: number;
                z: number;
                w: number;
            }, {
                x: number;
                y: number;
                z: number;
                w: number;
            }>;
            scale: z.ZodDefault<z.ZodObject<{
                x: z.ZodNumber;
                y: z.ZodNumber;
                z: z.ZodNumber;
            }, "strip", z.ZodTypeAny, {
                x: number;
                y: number;
                z: number;
            }, {
                x: number;
                y: number;
                z: number;
            }>>;
            trackableId: z.ZodOptional<z.ZodString>;
        }, "strip", z.ZodTypeAny, {
            type: "door" | "window" | "mirror" | "vent" | "corner";
            id: string;
            name: string;
            position: {
                x: number;
                y: number;
                z: number;
            };
            rotation: {
                x: number;
                y: number;
                z: number;
                w: number;
            };
            scale: {
                x: number;
                y: number;
                z: number;
            };
            trackableId?: string | undefined;
        }, {
            type: "door" | "window" | "mirror" | "vent" | "corner";
            id: string;
            name: string;
            position: {
                x: number;
                y: number;
                z: number;
            };
            rotation: {
                x: number;
                y: number;
                z: number;
                w: number;
            };
            scale?: {
                x: number;
                y: number;
                z: number;
            } | undefined;
            trackableId?: string | undefined;
        }>, "many">;
        otherPlayers: z.ZodArray<z.ZodObject<Omit<{
            id: z.ZodString;
            name: z.ZodString;
            isHost: z.ZodBoolean;
            joinedAt: z.ZodNumber;
            frontCameraOptIn: z.ZodDefault<z.ZodBoolean>;
            token: z.ZodOptional<z.ZodString>;
        }, "frontCameraOptIn" | "token">, "strip", z.ZodTypeAny, {
            id: string;
            name: string;
            isHost: boolean;
            joinedAt: number;
        }, {
            id: string;
            name: string;
            isHost: boolean;
            joinedAt: number;
        }>, "many">;
        phase: z.ZodEnum<["lobby", "scan", "play", "ended"]>;
        isHost: z.ZodBoolean;
        anchorMapVersion: z.ZodNumber;
        personalState: z.ZodRecord<z.ZodString, z.ZodUnknown>;
    }, "strip", z.ZodTypeAny, {
        isHost: boolean;
        phase: "lobby" | "scan" | "play" | "ended";
        anchorMapVersion: number;
        playerId: string;
        visibleAnchors: {
            type: "door" | "window" | "mirror" | "vent" | "corner";
            id: string;
            name: string;
            position: {
                x: number;
                y: number;
                z: number;
            };
            rotation: {
                x: number;
                y: number;
                z: number;
                w: number;
            };
            scale: {
                x: number;
                y: number;
                z: number;
            };
            trackableId?: string | undefined;
        }[];
        otherPlayers: {
            id: string;
            name: string;
            isHost: boolean;
            joinedAt: number;
        }[];
        personalState: Record<string, unknown>;
    }, {
        isHost: boolean;
        phase: "lobby" | "scan" | "play" | "ended";
        anchorMapVersion: number;
        playerId: string;
        visibleAnchors: {
            type: "door" | "window" | "mirror" | "vent" | "corner";
            id: string;
            name: string;
            position: {
                x: number;
                y: number;
                z: number;
            };
            rotation: {
                x: number;
                y: number;
                z: number;
                w: number;
            };
            scale?: {
                x: number;
                y: number;
                z: number;
            } | undefined;
            trackableId?: string | undefined;
        }[];
        otherPlayers: {
            id: string;
            name: string;
            isHost: boolean;
            joinedAt: number;
        }[];
        personalState: Record<string, unknown>;
    }>;
    readonly readyUpdate: z.ZodObject<{
        playerId: z.ZodString;
        ready: z.ZodBoolean;
        allReady: z.ZodBoolean;
    }, "strip", z.ZodTypeAny, {
        playerId: string;
        ready: boolean;
        allReady: boolean;
    }, {
        playerId: string;
        ready: boolean;
        allReady: boolean;
    }>;
};
export type ClientToServerEventMap = {
    [K in keyof typeof ClientToServerEvents]: z.infer<typeof ClientToServerEvents[K]>;
};
export type ServerToClientEventMap = {
    [K in keyof typeof ServerToClientEvents]: z.infer<typeof ServerToClientEvents[K]>;
};
export declare function safeParse<T>(schema: z.ZodSchema<T>, data: unknown): {
    success: true;
    data: T;
} | {
    success: false;
    error: z.ZodError;
};
export declare const EventSchemas: {
    readonly createRoom: z.ZodObject<{
        hostName: z.ZodString;
        frontCameraOptIn: z.ZodDefault<z.ZodBoolean>;
    }, "strip", z.ZodTypeAny, {
        frontCameraOptIn: boolean;
        hostName: string;
    }, {
        hostName: string;
        frontCameraOptIn?: boolean | undefined;
    }>;
    readonly join: z.ZodObject<{
        partyId: z.ZodString;
        playerName: z.ZodString;
        frontCameraOptIn: z.ZodDefault<z.ZodBoolean>;
        token: z.ZodOptional<z.ZodString>;
    }, "strip", z.ZodTypeAny, {
        frontCameraOptIn: boolean;
        partyId: string;
        playerName: string;
        token?: string | undefined;
    }, {
        partyId: string;
        playerName: string;
        frontCameraOptIn?: boolean | undefined;
        token?: string | undefined;
    }>;
    readonly reconnect: z.ZodObject<{
        partyId: z.ZodString;
        token: z.ZodString;
    }, "strip", z.ZodTypeAny, {
        token: string;
        partyId: string;
    }, {
        token: string;
        partyId: string;
    }>;
    readonly leave: z.ZodObject<{
        playerId: z.ZodString;
        token: z.ZodString;
    }, "strip", z.ZodTypeAny, {
        token: string;
        playerId: string;
    }, {
        token: string;
        playerId: string;
    }>;
    readonly ready: z.ZodObject<{
        playerId: z.ZodString;
        token: z.ZodString;
        ready: z.ZodBoolean;
    }, "strip", z.ZodTypeAny, {
        token: string;
        playerId: string;
        ready: boolean;
    }, {
        token: string;
        playerId: string;
        ready: boolean;
    }>;
    readonly anchorTagged: z.ZodObject<{
        anchor: z.ZodObject<{
            id: z.ZodString;
            type: z.ZodEnum<["door", "window", "mirror", "vent", "corner"]>;
            name: z.ZodString;
            position: z.ZodObject<{
                x: z.ZodNumber;
                y: z.ZodNumber;
                z: z.ZodNumber;
            }, "strip", z.ZodTypeAny, {
                x: number;
                y: number;
                z: number;
            }, {
                x: number;
                y: number;
                z: number;
            }>;
            rotation: z.ZodObject<{
                x: z.ZodNumber;
                y: z.ZodNumber;
                z: z.ZodNumber;
                w: z.ZodNumber;
            }, "strip", z.ZodTypeAny, {
                x: number;
                y: number;
                z: number;
                w: number;
            }, {
                x: number;
                y: number;
                z: number;
                w: number;
            }>;
            scale: z.ZodDefault<z.ZodObject<{
                x: z.ZodNumber;
                y: z.ZodNumber;
                z: z.ZodNumber;
            }, "strip", z.ZodTypeAny, {
                x: number;
                y: number;
                z: number;
            }, {
                x: number;
                y: number;
                z: number;
            }>>;
            trackableId: z.ZodOptional<z.ZodString>;
        }, "strip", z.ZodTypeAny, {
            type: "door" | "window" | "mirror" | "vent" | "corner";
            id: string;
            name: string;
            position: {
                x: number;
                y: number;
                z: number;
            };
            rotation: {
                x: number;
                y: number;
                z: number;
                w: number;
            };
            scale: {
                x: number;
                y: number;
                z: number;
            };
            trackableId?: string | undefined;
        }, {
            type: "door" | "window" | "mirror" | "vent" | "corner";
            id: string;
            name: string;
            position: {
                x: number;
                y: number;
                z: number;
            };
            rotation: {
                x: number;
                y: number;
                z: number;
                w: number;
            };
            scale?: {
                x: number;
                y: number;
                z: number;
            } | undefined;
            trackableId?: string | undefined;
        }>;
    }, "strip", z.ZodTypeAny, {
        anchor: {
            type: "door" | "window" | "mirror" | "vent" | "corner";
            id: string;
            name: string;
            position: {
                x: number;
                y: number;
                z: number;
            };
            rotation: {
                x: number;
                y: number;
                z: number;
                w: number;
            };
            scale: {
                x: number;
                y: number;
                z: number;
            };
            trackableId?: string | undefined;
        };
    }, {
        anchor: {
            type: "door" | "window" | "mirror" | "vent" | "corner";
            id: string;
            name: string;
            position: {
                x: number;
                y: number;
                z: number;
            };
            rotation: {
                x: number;
                y: number;
                z: number;
                w: number;
            };
            scale?: {
                x: number;
                y: number;
                z: number;
            } | undefined;
            trackableId?: string | undefined;
        };
    }>;
    readonly allStop: z.ZodObject<{
        reason: z.ZodString;
        triggeredBy: z.ZodString;
        timestamp: z.ZodNumber;
    }, "strip", z.ZodTypeAny, {
        reason: string;
        triggeredBy: string;
        timestamp: number;
    }, {
        reason: string;
        triggeredBy: string;
        timestamp: number;
    }>;
    readonly phaseRequest: z.ZodObject<{
        targetPhase: z.ZodEnum<["scan", "play"]>;
    }, "strip", z.ZodTypeAny, {
        targetPhase: "scan" | "play";
    }, {
        targetPhase: "scan" | "play";
    }>;
};
//# sourceMappingURL=events.d.ts.map